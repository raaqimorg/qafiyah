export const MAX_SHARE_TEXT_LENGTH = 280;

export const SECONDS_PER_HOUR = 3600;

export const POEMS_PER_PAGE = 30;
export const POETS_PER_PAGE = 30;
export const SEARCH_POEMS_PER_PAGE = 20;

export const POEM_SLUGS_PER_PAGE = 45_000;
export const POET_SLUGS_PER_PAGE = 45_000;
export const SEARCH_POETS_PER_PAGE = 20;

export const MAX_SEARCH_RESULT_COUNT = 10_000;

export const MAX_FILTER_VALUE_COUNT = 100;
export const MAX_SEARCH_QUERY_LENGTH = 100;

export const SEARCH_SECTIONS = ['poems', 'poets'] as const;
export type SearchSection = (typeof SEARCH_SECTIONS)[number];

export const DEFAULT_LOCALE = 'ar';

export const LOCALES = {
  ar: { htmlLang: 'ar', dir: 'rtl', ogLocale: 'ar_AR' },
  en: { htmlLang: 'en', dir: 'ltr', ogLocale: 'en_US' },
} as const satisfies Readonly<
  Record<
    string,
    { readonly htmlLang: string; readonly dir: 'ltr' | 'rtl'; readonly ogLocale: string }
  >
>;

export type Locale = keyof typeof LOCALES;

export const PRODUCTION_DOMAIN = 'qafiyah.com';
export const PRODUCTION_SITE_URL = `https://${PRODUCTION_DOMAIN}`;
export const PRODUCTION_API_URL = 'https://api.qafiyah.com';
export const PRODUCTION_MCP_URL = `https://mcp.${PRODUCTION_DOMAIN}/mcp`;
export const POSTHOG_PROXY_URL = `https://ix.${PRODUCTION_DOMAIN}`;
export const CDN_URL = `https://cdn.${PRODUCTION_DOMAIN}`;

export const X_SHARE_INTENT_URL = 'https://x.com/intent/tweet';
export const FACEBOOK_SHARE_URL = 'https://www.facebook.com/sharer/sharer.php';
export const WHATSAPP_SHARE_URL = 'https://wa.me/';
export const TELEGRAM_SHARE_URL = 'https://t.me/share/url';

export const X_HANDLE = 'qafiyahx';
export const X_PROFILE_URL = `https://x.com/${X_HANDLE}`;

const TELEGRAM_HANDLE = 'qafiyahx';
export const TELEGRAM_URL = `https://t.me/${TELEGRAM_HANDLE}`;

const GITHUB_REPO = 'raaqimorg/qafiyah';
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;

export const RAAQIM_URL = 'https://raaqim.org';

export const SUPPORT_EMAIL = `issues@${PRODUCTION_DOMAIN}`;
export const CONTACT_EMAIL = `mail@${PRODUCTION_DOMAIN}`;
export const SECURITY_EMAIL = `security@${PRODUCTION_DOMAIN}`;
export const API_EMAIL = `api@${PRODUCTION_DOMAIN}`;
export const SPONSORS_EMAIL = `sponsors@${PRODUCTION_DOMAIN}`;
export const PRIVACY_EMAIL = `privacy@${PRODUCTION_DOMAIN}`;
export const COPYRIGHT_EMAIL = `copyright@${PRODUCTION_DOMAIN}`;
export const LEGAL_EMAIL = `legal@${PRODUCTION_DOMAIN}`;

export const API_V1_PREFIX = '/v1';
export const API_RANDOM_POEM_PATH = `${API_V1_PREFIX}/poems/random`;
export const API_KEY_HEADER = 'x-api-key';
export const CLOUDFLARE_CONNECTING_IP_HEADER = 'cf-connecting-ip';
export const CLIENT_IP_HEADER = 'x-real-ip';
export const MAX_ACTIVE_API_KEYS_PER_USER = 2;

export const DEV_WEB_PORT = 4321;
export const DEV_API_PORT = 8787;
export const DEV_MCP_PORT = 8788;
export const DEV_POSTGRES_PORT = 5434;

export const DEV_GATEWAY_PORT = 8090;
export const DEV_GRAFANA_PORT = 3300;
