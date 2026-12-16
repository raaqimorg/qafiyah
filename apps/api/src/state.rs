use std::sync::Arc;

use ipnet::IpNet;

use crate::accounts::api_keys::cache::KeyCache;
use crate::accounts::api_keys::repository::PgKeys;
use crate::accounts::api_keys::service::KeyRepository;
use crate::accounts::api_keys::static_keys::Keys;
use crate::accounts::sessions::repository::PgSessions;
use crate::accounts::sessions::service::SessionRepository;
use crate::accounts::usage::service::UsageRecorder;
use crate::accounts::users::repository::PgUsers;
use crate::accounts::users::service::UserRepository;
use crate::database::PgPool;
use crate::feelings::repository::PgFeelings;
use crate::feelings::service::FeelingRepository;
use crate::observability::metrics::Metrics;
use crate::poems::repository::PgPoems;
use crate::poems::service::PoemRepository;
use crate::poets::repository::PgPoets;
use crate::poets::service::PoetRepository;
use crate::rate_limit::buckets::McpLimits;
use crate::rate_limit::limiter::Limiter;
use crate::search::service::SearchIndex;
use crate::taxonomies::repository::PgTaxonomy;
use crate::taxonomies::service::TaxonomyRepository;
use crate::translations::repository::PgTranslations;
use crate::translations::service::TranslationRepository;
use crate::word_endings::repository::PgWordEndings;
use crate::word_endings::service::WordEndingRepository;

#[derive(Clone)]
pub struct AppState {
    pub poems: Arc<dyn PoemRepository>,
    pub poets: Arc<dyn PoetRepository>,
    pub taxonomy: Arc<dyn TaxonomyRepository>,
    pub feelings: Arc<dyn FeelingRepository>,
    pub word_endings: Arc<dyn WordEndingRepository>,
    pub translations: Arc<dyn TranslationRepository>,
    pub search: Arc<dyn SearchIndex>,
    pub users: Arc<dyn UserRepository>,
    pub sessions: Arc<dyn SessionRepository>,
    pub api_keys: Arc<dyn KeyRepository>,
    pub keys: Arc<Keys>,
    pub limiter: Arc<Limiter>,
    pub key_cache: Arc<KeyCache>,
    pub usage: Arc<UsageRecorder>,
    pub anon_requests: u32,
    pub mcp: McpLimits,
    pub trusted_proxies: Arc<[IpNet]>,
    pub metrics: Metrics,
}

impl AppState {
    pub fn new(
        corpus: PgPool,
        accounts: PgPool,
        search: Arc<dyn SearchIndex>,
        keys: Keys,
        anon_requests: u32,
        mcp: McpLimits,
        metrics: Metrics,
    ) -> Self {
        Self {
            poems: Arc::new(PgPoems::new(corpus.clone())),
            poets: Arc::new(PgPoets::new(corpus.clone())),
            taxonomy: Arc::new(PgTaxonomy::new(corpus.clone())),
            feelings: Arc::new(PgFeelings::new(corpus.clone())),
            word_endings: Arc::new(PgWordEndings::new(corpus.clone())),
            translations: Arc::new(PgTranslations::new(corpus)),
            search,
            users: Arc::new(PgUsers::new(accounts.clone())),
            sessions: Arc::new(PgSessions::new(accounts.clone())),
            api_keys: Arc::new(PgKeys::new(accounts)),
            keys: Arc::new(keys),
            limiter: Arc::new(Limiter::default()),
            key_cache: Arc::new(KeyCache::default()),
            usage: Arc::new(UsageRecorder::default()),
            anon_requests,
            mcp,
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
