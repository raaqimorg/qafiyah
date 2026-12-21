import { afterEach, describe, expect, test, vi } from 'vitest';

import { CACHED_USER_STORAGE_KEY } from '@/lib/account/cached-user';
import { SIGNED_IN_HINT_COOKIE } from '@/lib/account/signed-in-hint';

const SIGNED_IN = JSON.stringify({ displayName: 'أحمد', avatarUrl: null });
const CACHED = JSON.stringify({
  displayName: 'أحمد',
  avatarUrl: null,
  avatarData: null,
  avatarFetchedAt: null,
  avatarFailedAt: null,
});

function fakeBrowser(cookie: string, cached?: string) {
  const store = new Map<string, string>();
  if (cached !== undefined) store.set(CACHED_USER_STORAGE_KEY, cached);
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
  };
  const document = { cookie, documentElement: { dataset: {} as Record<string, string> } };
  vi.stubGlobal('document', document);
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { localStorage: storage });
  return { document, storage, store };
}

function respondWith(...answers: (Response | Error)[]) {
  const fetch = vi.fn(async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error('no answer left');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const AVATAR_URL = 'https://avatars.test/a';
const OLD_AVATAR = 'data:image/webp;base64,T0xE';
const NEW_AVATAR = 'data:image/webp;base64,TkVX';
const NOW = 1_800_000_000_000;
const HOUR_MILLISECONDS = 60 * 60 * 1000;

function cachedAvatar(fetchedAt: number | null): string {
  return JSON.stringify({
    displayName: 'أحمد',
    avatarUrl: AVATAR_URL,
    avatarData: OLD_AVATAR,
    avatarFetchedAt: fetchedAt,
    avatarFailedAt: null,
  });
}

function avatarBrowser(cached: string) {
  const browser = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`, cached);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ close: vi.fn() }))
  );
  vi.stubGlobal('document', {
    ...browser.document,
    createElement: () => ({
      getContext: () => ({ drawImage: vi.fn() }),
      toDataURL: () => NEW_AVATAR,
    }),
  });
  return browser;
}

function meWithAvatar(): Response {
  return new Response(JSON.stringify({ displayName: 'أحمد', avatarUrl: AVATAR_URL }), {
    status: 200,
  });
}

async function freshSession() {
  vi.resetModules();
  return await import('./current-user');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loadCurrentUser', () => {
  test('a visitor without the signed-in hint is anonymous without a request', async () => {
    const { storage } = fakeBrowser('', CACHED);
    const fetch = respondWith();
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'anonymous' });
    expect(fetch).not.toHaveBeenCalled();
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
  });

  test('sends one /api/me request however many controls ask', async () => {
    fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`);
    const fetch = respondWith(new Response(null, { status: 204 }));
    const { loadCurrentUser } = await freshSession();

    const [first, second] = await Promise.all([loadCurrentUser(), loadCurrentUser()]);
    await loadCurrentUser();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/me', { credentials: 'same-origin' });
    expect(second).toBe(first);
    expect(first).toEqual({ kind: 'anonymous' });
  });

  test('a signed-out answer clears the hint, the user attribute, and the cached user', async () => {
    const { document, storage, store } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`, CACHED);
    document.documentElement.dataset['user'] = 'signed-in';
    respondWith(new Response(null, { status: 204 }));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'anonymous' });
    expect(document.cookie).toBe(
      `${SIGNED_IN_HINT_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`
    );
    expect(document.documentElement.dataset['user']).toBeUndefined();
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
    expect(store.has(CACHED_USER_STORAGE_KEY)).toBe(false);
  });

  test('a signed-in answer keeps the hint and caches the user once for both controls', async () => {
    const { document, storage, store } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`);
    respondWith(new Response(SIGNED_IN, { status: 200 }));
    const { loadCurrentUser } = await freshSession();

    const [first] = await Promise.all([loadCurrentUser(), loadCurrentUser()]);

    expect(first).toEqual({
      kind: 'signed-in',
      user: {
        displayName: 'أحمد',
        avatarUrl: null,
        avatarData: null,
        avatarFetchedAt: null,
        avatarFailedAt: null,
      },
    });
    expect(document.cookie).toBe(`${SIGNED_IN_HINT_COOKIE}=1`);
    expect(document.documentElement.dataset['user']).toBe('signed-in');
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(store.get(CACHED_USER_STORAGE_KEY)).toBe(CACHED);
  });

  test('fetches the avatar once for both controls', async () => {
    fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`);
    const fetch = respondWith(
      new Response(JSON.stringify({ displayName: 'أحمد', avatarUrl: 'https://avatars.test/a' }), {
        status: 200,
      }),
      new Response(null, { status: 404 })
    );
    const { loadCurrentUser } = await freshSession();

    const [first] = await Promise.all([loadCurrentUser(), loadCurrentUser()]);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(first).toMatchObject({
      kind: 'signed-in',
      user: { avatarUrl: 'https://avatars.test/a', avatarData: null },
    });
  });

  test('a failed request leaves the hint and the cached user alone', async () => {
    const { document, storage } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`, CACHED);
    respondWith(new TypeError('Failed to fetch'));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'failed' });
    expect(document.cookie).toBe(`${SIGNED_IN_HINT_COOKIE}=1`);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  test('an error page that is not JSON counts as failed', async () => {
    const { document, storage } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`, CACHED);
    respondWith(new Response('<html>Bad gateway</html>', { status: 502 }));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'failed' });
    expect(document.cookie).toBe(`${SIGNED_IN_HINT_COOKIE}=1`);
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  test('a failed request ends the loading placeholder, so it does not pulse for the life of the page', async () => {
    const { document } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`);
    document.documentElement.dataset['user'] = 'loading';
    respondWith(new Response(null, { status: 503 }));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'failed' });
    expect(document.documentElement.dataset['user']).toBeUndefined();
  });

  test('a failed request keeps the cached user that the page already shows', async () => {
    const { document } = fakeBrowser(`${SIGNED_IN_HINT_COOKIE}=1`, CACHED);
    document.documentElement.dataset['user'] = 'signed-in';
    respondWith(new TypeError('Failed to fetch'));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toEqual({ kind: 'failed' });
    expect(document.documentElement.dataset['user']).toBe('signed-in');
  });
});

describe('the cached avatar', () => {
  test('is reused without a fetch while it is less than a day old', async () => {
    avatarBrowser(cachedAvatar(NOW - 23 * HOUR_MILLISECONDS));
    const fetch = respondWith(meWithAvatar());
    const { loadCurrentUser } = await freshSession();

    const result = await loadCurrentUser();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ user: { avatarData: OLD_AVATAR } });
  });

  test('is fetched again once it is a day old, so a new picture at the same URL shows', async () => {
    const { store } = avatarBrowser(cachedAvatar(NOW - 25 * HOUR_MILLISECONDS));
    const fetch = respondWith(meWithAvatar(), new Response('image', { status: 200 }));
    const { loadCurrentUser } = await freshSession();

    const result = await loadCurrentUser();

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      user: { avatarData: NEW_AVATAR, avatarFetchedAt: NOW, avatarFailedAt: null },
    });
    expect(store.get(CACHED_USER_STORAGE_KEY)).toContain(NEW_AVATAR);
  });

  test('is fetched again when it was cached before the fetch time was kept', async () => {
    avatarBrowser(cachedAvatar(null));
    const fetch = respondWith(meWithAvatar(), new Response('image', { status: 200 }));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toMatchObject({ user: { avatarData: NEW_AVATAR } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('stays when the refetch fails, and the next try waits five minutes', async () => {
    const fetchedAt = NOW - 25 * HOUR_MILLISECONDS;
    avatarBrowser(cachedAvatar(fetchedAt));
    respondWith(meWithAvatar(), new Response(null, { status: 502 }));
    const { loadCurrentUser } = await freshSession();

    expect(await loadCurrentUser()).toMatchObject({
      user: { avatarData: OLD_AVATAR, avatarFetchedAt: fetchedAt, avatarFailedAt: NOW },
    });

    vi.spyOn(Date, 'now').mockReturnValue(NOW + 4 * 60 * 1000);
    const retry = respondWith(meWithAvatar());
    const second = await freshSession();
    expect(await second.loadCurrentUser()).toMatchObject({ user: { avatarData: OLD_AVATAR } });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
