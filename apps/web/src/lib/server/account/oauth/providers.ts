import { IS_DEV } from '@/env';
import {
  OAUTH_GITHUB_CLIENT_ID,
  OAUTH_GITHUB_CLIENT_SECRET,
  OAUTH_GOOGLE_CLIENT_ID,
  OAUTH_GOOGLE_CLIENT_SECRET,
} from '@/lib/server/env';
import { PRODUCTION_SITE_URL } from '@qafiyah/config';

const PROVIDER_NAMES = ['google', 'github'] as const;

export type ProviderName = (typeof PROVIDER_NAMES)[number];

type Provider = {
  readonly authorize: string;
  readonly token: string;
  readonly scope: string;
};

export const PROVIDERS: Readonly<Record<ProviderName, Provider>> = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
  },
  github: {
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email',
  },
};

export function resolveProvider(raw: string | undefined): ProviderName | undefined {
  return PROVIDER_NAMES.find((candidate) => candidate === raw);
}

export function isProviderConfigured(provider: ProviderName): boolean {
  return provider === 'google'
    ? OAUTH_GOOGLE_CLIENT_ID !== '' && OAUTH_GOOGLE_CLIENT_SECRET !== ''
    : OAUTH_GITHUB_CLIENT_ID !== '' && OAUTH_GITHUB_CLIENT_SECRET !== '';
}

export function getOAuthClientId(provider: ProviderName): string {
  return provider === 'google' ? OAUTH_GOOGLE_CLIENT_ID : OAUTH_GITHUB_CLIENT_ID;
}

function siteOrigin(requestUrl: URL): string {
  return IS_DEV ? requestUrl.origin : PRODUCTION_SITE_URL;
}

export function redirectUriFor(provider: ProviderName, requestUrl: URL): string {
  return `${siteOrigin(requestUrl)}/auth/callback/${provider}`;
}

export function authorizeUrl(
  provider: ProviderName,
  state: string,
  redirectUri: string,
  clientId: string
): string {
  const url = new URL(PROVIDERS[provider].authorize);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', PROVIDERS[provider].scope);
  url.searchParams.set('state', state);
  return url.toString();
}
