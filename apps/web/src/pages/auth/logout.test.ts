import { afterEach, describe, expect, it, vi } from 'vitest';

process.env['INTERNAL_API_URL'] = 'http://api.test';
process.env['STATIC_API_KEY_INTERNAL'] = 'internal-key';

import { fakeContext } from '@/test/context';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return await import('./logout');
}

describe('POST /auth/logout', () => {
  it('clears both cookies and redirects home when signed out', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { POST } = await load();
    const response = await POST(fakeContext({ method: 'POST' }));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    const setCookies = response.headers.get('set-cookie') ?? '';
    expect(setCookies).toContain('qafiyah_session=;');
    expect(setCookies).toContain('qafiyah_signed_in=;');
    expect(setCookies).toContain('qafiyah_new_api_key=; Path=/account;');
    expect(setCookies).toContain('qafiyah_new_api_key=; Path=/en/account;');
  });

  it('deletes the session on the API when a session cookie is present', async () => {
    let deletedUrl = '';
    let sentBody: unknown;
    const mock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (typeof url === 'string') deletedUrl = url;
      else if (url instanceof URL) deletedUrl = url.href;
      else deletedUrl = url.url;
      sentBody = init?.body;
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal('fetch', mock);
    const { POST } = await load();
    const response = await POST(
      fakeContext({ method: 'POST', cookies: { qafiyah_session: 'sess-1' } })
    );
    expect(response.status).toBe(302);
    expect(deletedUrl).toBe('http://api.test/account/sessions/revoke');
    expect(sentBody).toBe(JSON.stringify({ id: 'sess-1' }));
  });

  it('ends every session of the account when asked to sign out of all devices', async () => {
    const calls: { path: string; method: string; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          path: new URL(url).pathname,
          method: init?.method ?? 'GET',
          body: init?.body,
        });
        if (new URL(url).pathname === '/account/sessions/resolve') {
          return new Response(
            JSON.stringify({ id: 7, email: 'a@b.test', displayName: null, avatarUrl: null }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(null, { status: 204 });
      })
    );
    const { POST } = await load();
    const response = await POST(
      fakeContext({
        method: 'POST',
        cookies: { qafiyah_session: 'sess-1' },
        body: new URLSearchParams({ scope: 'all' }),
      })
    );
    expect(response.status).toBe(302);
    expect(calls).toContainEqual({
      path: '/account/sessions',
      method: 'DELETE',
      body: JSON.stringify({ userId: 7 }),
    });
    expect(calls.some((call) => call.path === '/account/sessions/revoke')).toBe(false);
  });

  it('sends an English page back to the English home page', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { POST } = await load();
    const response = await POST(
      fakeContext({ method: 'POST', body: new URLSearchParams({ locale: 'en' }) })
    );
    expect(response.headers.get('location')).toBe('/en');
  });
});
