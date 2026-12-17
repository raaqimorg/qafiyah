use std::sync::Arc;

use ipnet::IpNet;

use crate::database::PgPool;
use crate::features::accounts::api_keys::cache::ApiKeyCache;
use crate::features::accounts::api_keys::repository::ApiKeyRepository;
use crate::features::accounts::api_keys::repository::PgApiKeyRepository;
use crate::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use crate::features::accounts::sessions::repository::PgSessionRepository;
use crate::features::accounts::sessions::repository::SessionRepository;
use crate::features::accounts::usage::service::UsageRecorder;
use crate::features::accounts::users::repository::PgUserRepository;
use crate::features::accounts::users::repository::UserRepository;
use crate::features::feelings::repository::{FeelingRepository, PgFeelingRepository};
use crate::features::poems::repository::{PgPoemRepository, PoemRepository};
use crate::features::poets::repository::{PgPoetRepository, PoetRepository};
use crate::features::search::service::SearchIndex;
use crate::features::taxonomies::repository::{PgTaxonomyRepository, TaxonomyRepository};
use crate::features::translations::repository::{PgTranslationRepository, TranslationRepository};
use crate::features::word_endings::repository::{PgWordEndingRepository, WordEndingRepository};
use crate::observability::metrics::Metrics;
use crate::rate_limit::buckets::McpRequestLimits;
use crate::rate_limit::limiter::Limiter;

#[derive(Clone)]
pub struct AppState {
    pub poems: Arc<dyn PoemRepository>,
    pub poets: Arc<dyn PoetRepository>,
    pub taxonomies: Arc<dyn TaxonomyRepository>,
    pub feelings: Arc<dyn FeelingRepository>,
    pub word_endings: Arc<dyn WordEndingRepository>,
    pub translations: Arc<dyn TranslationRepository>,
    pub search: Arc<dyn SearchIndex>,
    pub users: Arc<dyn UserRepository>,
    pub sessions: Arc<dyn SessionRepository>,
    pub api_keys: Arc<dyn ApiKeyRepository>,
    pub static_api_keys: Arc<StaticApiKeys>,
    pub limiter: Arc<Limiter>,
    pub api_key_cache: Arc<ApiKeyCache>,
    pub usage: Arc<UsageRecorder>,
    pub anonymous_hourly_request_limit: u32,
    pub mcp_request_limits: McpRequestLimits,
    pub trusted_proxies: Arc<[IpNet]>,
    pub metrics: Metrics,
}

impl AppState {
    pub fn new(
        corpus: PgPool,
        accounts: PgPool,
        search: Arc<dyn SearchIndex>,
        static_api_keys: StaticApiKeys,
        anonymous_hourly_request_limit: u32,
        mcp_request_limits: McpRequestLimits,
        metrics: Metrics,
    ) -> Self {
        Self {
            poems: Arc::new(PgPoemRepository::new(corpus.clone())),
            poets: Arc::new(PgPoetRepository::new(corpus.clone())),
            taxonomies: Arc::new(PgTaxonomyRepository::new(corpus.clone())),
            feelings: Arc::new(PgFeelingRepository::new(corpus.clone())),
            word_endings: Arc::new(PgWordEndingRepository::new(corpus.clone())),
            translations: Arc::new(PgTranslationRepository::new(corpus)),
            search,
            users: Arc::new(PgUserRepository::new(accounts.clone())),
            sessions: Arc::new(PgSessionRepository::new(accounts.clone())),
            api_keys: Arc::new(PgApiKeyRepository::new(accounts)),
            static_api_keys: Arc::new(static_api_keys),
            limiter: Arc::new(Limiter::default()),
            api_key_cache: Arc::new(ApiKeyCache::default()),
            usage: Arc::new(UsageRecorder::default()),
            anonymous_hourly_request_limit,
            mcp_request_limits,
            trusted_proxies: Arc::default(),
            metrics,
        }
    }

    pub fn with_trusted_proxies(self, trusted_proxies: Vec<IpNet>) -> Self {
        Self {
            trusted_proxies: trusted_proxies.into(),
            ..self
        }
    }
}
