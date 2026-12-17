import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeUrl, PROVIDERS, resolveProvider } from './providers';

describe('resolveProvider', () => {
  it('accepts the two supported providers', () => {
    expect(resolveProvider('google')).toBe('google');
    expect(resolveProvider('github')).toBe('github');
  });

  it('refuses anything else', () => {
    expect(resolveProvider('facebook')).toBeUndefined();
    expect(resolveProvider('')).toBeUndefined();
    expect(resolveProvider(undefined)).toBeUndefined();
    expect(resolveProvider('../../etc')).toBeUndefined();
  });
});

describe('authorizeUrl', () => {
  it('carries the scopes the verified-email check needs', () => {
    expect(PROVIDERS.google.scope).toContain('email');
    expect(PROVIDERS.github.scope).toContain('user:email');
  });

  it('includes state and the redirect uri', () => {
    const url = new URL(
      authorizeUrl('google', 'st8', 'https://qafiyah.com/auth/callback/google', 'cid')
    );
    expect(url.searchParams.get('state')).toBe('st8');
    expect(url.searchParams.get('redirect_uri')).toBe('https://qafiyah.com/auth/callback/google');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('cid');
  });
});

async function loadWithIsDev(isDev: boolean) {
  vi.resetModules();
  vi.doMock('@/env', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/env')>()),
    IS_DEV: isDev,
  }));
  const loaded = await import('./providers');
  vi.doUnmock('@/env');
  return loaded;
}

describe('redirectUriFor', () => {
  it('uses the request origin in dev', async () => {
    const { redirectUriFor } = await loadWithIsDev(true);
    expect(redirectUriFor('google', new URL('https://dev.local/auth/google'))).toBe(
      'https://dev.local/auth/callback/google'
    );
  });

  it('uses the production site url in production', async () => {
    const { redirectUriFor } = await loadWithIsDev(false);
    expect(redirectUriFor('google', new URL('https://dev.local/auth/google'))).toBe(
      'https://qafiyah.com/auth/callback/google'
    );
  });
});

describe('isProviderConfigured', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('is false for both providers when no client is set', async () => {
    process.env['OAUTH_GOOGLE_CLIENT_ID'] = '';
    process.env['OAUTH_GOOGLE_CLIENT_SECRET'] = '';
    process.env['OAUTH_GITHUB_CLIENT_ID'] = '';
    process.env['OAUTH_GITHUB_CLIENT_SECRET'] = '';
    const { isProviderConfigured } = await import('./providers');
    expect(isProviderConfigured('google')).toBe(false);
    expect(isProviderConfigured('github')).toBe(false);
  });

  it('is true only when both the id and the secret are set', async () => {
    process.env['OAUTH_GOOGLE_CLIENT_ID'] = 'gid';
    process.env['OAUTH_GOOGLE_CLIENT_SECRET'] = '';
    const { isProviderConfigured } = await import('./providers');
    expect(isProviderConfigured('google')).toBe(false);
    process.env['OAUTH_GOOGLE_CLIENT_SECRET'] = 'gsecret';
    vi.resetModules();
    const reloaded = await import('./providers');
    expect(reloaded.isProviderConfigured('google')).toBe(true);
  });
});

describe('getOAuthClientId', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('returns the matching client id', async () => {
    process.env['OAUTH_GOOGLE_CLIENT_ID'] = 'gid';
    process.env['OAUTH_GITHUB_CLIENT_ID'] = 'hid';
    const { getOAuthClientId } = await import('./providers');
    expect(getOAuthClientId('google')).toBe('gid');
    expect(getOAuthClientId('github')).toBe('hid');
  });
});
