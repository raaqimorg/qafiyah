import { afterEach, describe, expect, it, vi } from 'vitest';

process.env['INTERNAL_API_URL'] = 'http://api.test';
process.env['STATIC_API_KEY_INTERNAL'] = 'internal-key';

import { fakeContext } from '@/test/context';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return await import('./api-keys');
}

function signedInFetch() {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path === '/account/sessions/resolve') {
      return new Response(
        JSON.stringify({ id: 1, email: 'a@b.test', displayName: null, avatarUrl: null }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (path === '/account/api-keys') {
      return new Response(JSON.stringify({ value: 'qaf_NEWKEY123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(null, { status: 204 });
  });
}

function signedInFetchWithRevokeStatus(status: number) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path === '/account/sessions/resolve') {
      return new Response(
        JSON.stringify({ id: 1, email: 'a@b.test', displayName: null, avatarUrl: null }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (path === '/account/api-keys/5') {
      return new Response(null, { status });
    }
    return new Response(JSON.stringify({ value: 'qaf_NEWKEY123' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('POST /account/api-keys', () => {
  it('redirects to /login when anonymous', async () => {
    const { POST } = await load();
    const response = await POST(
      fakeContext({ method: 'POST', url: 'https://qafiyah.com/account/api-keys' })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/login');
  });

  it('creates a key and sets the short-lived new-key cookie', async () => {
    vi.stubGlobal('fetch', signedInFetch());
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'create' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account');
    expect(response.headers.get('set-cookie')).toContain('qafiyah_new_api_key=1%3Aqaf_NEWKEY123');
    expect(response.headers.get('set-cookie')).toContain('Path=/account');
  });

  it('scopes the new key cookie to the English account page when the form says English', async () => {
    vi.stubGlobal('fetch', signedInFetch());
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'create', locale: 'en' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.headers.get('location')).toBe('/en/account');
    expect(response.headers.get('set-cookie')).toContain('Path=/en/account;');
  });

  it('revokes a key and redirects back', async () => {
    const mock = signedInFetch();
    vi.stubGlobal('fetch', mock);
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'revoke', apiKeyId: '5' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account');
    const revoke = mock.mock.calls.find((c) =>
      (c[0] as string).endsWith('/account/api-keys/5?userId=1')
    );
    expect(revoke).toBeTruthy();
  });

  it('treats a 404 from revoke (already revoked) as success', async () => {
    vi.stubGlobal('fetch', signedInFetchWithRevokeStatus(404));
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'revoke', apiKeyId: '5' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account');
  });

  it('redirects with error when revoke fails', async () => {
    vi.stubGlobal('fetch', signedInFetchWithRevokeStatus(500));
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'revoke', apiKeyId: '5' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account?error=1');
  });

  it('redirects with error when apiKeyId is missing or zero', async () => {
    vi.stubGlobal('fetch', signedInFetch());
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'revoke' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account?error=1');
  });

  it('redirects with error rather than throwing when the body is not form data', async () => {
    vi.stubGlobal('fetch', signedInFetch());
    const { POST } = await load();
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body: 'not form data',
        headers: { 'content-type': 'text/plain' },
      })
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account?error=1');
  });

  it('sends an English page back to the English account page', async () => {
    vi.stubGlobal('fetch', signedInFetch());
    const { POST } = await load();
    const body = new URLSearchParams({ action: 'revoke', apiKeyId: '5', locale: 'en' });
    const response = await POST(
      fakeContext({
        method: 'POST',
        url: 'https://qafiyah.com/account/api-keys',
        cookies: { qafiyah_session: 'sess-1' },
        body,
      })
    );
    expect(response.headers.get('location')).toBe('/en/account');
  });
});
