import { describe, expect, it } from 'vitest';

import { CACHED_USER_STORAGE_KEY } from '@/lib/account/cached-user';

import { getInitial, isAvatarReady, readCachedUser, stateFromHint } from './cached-user';

function storage(entries: Readonly<Record<string, string>> = {}) {
  return {
    getItem: (key: string) => entries[key] ?? null,
  } as Pick<Storage, 'getItem'>;
}

describe('readCachedUser', () => {
  it('drops a cached avatar that is not a plain base64 image, since it goes into a CSS url()', () => {
    const s = storage({
      [CACHED_USER_STORAGE_KEY]: JSON.stringify({
        displayName: 'x',
        avatarUrl: 'https://x.test/a.png',
        avatarData: 'data:image/png;base64,AA") , url("https://evil.test/x',
        avatarFailedAt: null,
      }),
    });
    expect(readCachedUser(s)?.avatarData).toBeNull();
  });

  it('reads and normalizes a valid cached user', () => {
    const s = storage({
      [CACHED_USER_STORAGE_KEY]: JSON.stringify({
        displayName: 'أحمد',
        avatarUrl: 'https://x.test/a.png',
        avatarData: 'data:image/webp;base64,AAAA',
        avatarFetchedAt: 1000,
        avatarFailedAt: null,
      }),
    });
    expect(readCachedUser(s)).toEqual({
      displayName: 'أحمد',
      avatarUrl: 'https://x.test/a.png',
      avatarData: 'data:image/webp;base64,AAAA',
      avatarFetchedAt: 1000,
      avatarFailedAt: null,
    });
  });

  it('returns undefined for missing, corrupt, or non-object data', () => {
    expect(readCachedUser(storage())).toBeUndefined();
    expect(readCachedUser(storage({ [CACHED_USER_STORAGE_KEY]: '{corrupt' }))).toBeUndefined();
    expect(readCachedUser(storage({ [CACHED_USER_STORAGE_KEY]: '"a string"' }))).toBeUndefined();
  });

  it('rejects an avatarData that is not a data image', () => {
    const s = storage({
      [CACHED_USER_STORAGE_KEY]: JSON.stringify({
        avatarUrl: 'https://x.test/a.png',
        avatarData: 'javascript:alert(1)',
      }),
    });
    expect(readCachedUser(s)?.avatarData).toBeNull();
  });

  it('reads a user cached before avatarFetchedAt existed as never fetched', () => {
    const s = storage({
      [CACHED_USER_STORAGE_KEY]: JSON.stringify({
        displayName: 'x',
        avatarUrl: 'https://x.test/a.png',
        avatarData: 'data:image/webp;base64,AAAA',
        avatarFailedAt: null,
      }),
    });
    expect(readCachedUser(s)?.avatarFetchedAt).toBeNull();
  });
});

describe('isAvatarReady', () => {
  const base = {
    displayName: null,
    avatarUrl: null,
    avatarData: null,
    avatarFetchedAt: null,
    avatarFailedAt: null,
  };
  it('is ready immediately when there is no avatar to fetch', () => {
    expect(isAvatarReady(base)).toBe(true);
  });
  it('is not ready while an avatar is still pending', () => {
    expect(isAvatarReady({ ...base, avatarUrl: 'https://x.test/a.png' })).toBe(false);
  });
  it('is ready once the avatar data or a failure is cached', () => {
    expect(
      isAvatarReady({
        ...base,
        avatarUrl: 'https://x.test/a.png',
        avatarData: 'data:image/webp;base64,AAAA',
      })
    ).toBe(true);
    expect(isAvatarReady({ ...base, avatarUrl: 'https://x.test/a.png', avatarFailedAt: 123 })).toBe(
      true
    );
  });
});

describe('getInitial', () => {
  it('returns the uppercase first letter of the display name', () => {
    expect(getInitial({ displayName: 'ahmed' })).toBe('A');
  });
  it('falls back to the given text when the display name is missing or blank', () => {
    const user = {
      displayName: null,
      avatarUrl: null,
      avatarData: null,
      avatarFetchedAt: null,
      avatarFailedAt: null,
    };
    expect(getInitial(user, 'zed@example.com')).toBe('Z');
    expect(getInitial({ ...user, displayName: '   ' }, 'zed@example.com')).toBe('Z');
    expect(getInitial({ ...user, displayName: 'ahmed' }, 'zed@example.com')).toBe('A');
  });
  it('returns an empty string with no display name', () => {
    expect(getInitial({ displayName: null })).toBe('');
  });
});

describe('stateFromHint', () => {
  it('maps null to pending and anonymous to anonymous', () => {
    expect(stateFromHint(() => storage(), null)).toEqual({ kind: 'pending' });
    expect(stateFromHint(() => storage(), 'anonymous')).toEqual({ kind: 'anonymous' });
  });
  it('maps a ready cached user to signed-in', () => {
    const s = storage({
      [CACHED_USER_STORAGE_KEY]: JSON.stringify({
        displayName: 'أ',
        avatarUrl: null,
        avatarData: null,
        avatarFailedAt: null,
      }),
    });
    const state = stateFromHint(() => s, 'signed-in');
    expect(state.kind).toBe('signed-in');
  });
  it('maps an absent or unready user to loading', () => {
    expect(stateFromHint(() => storage(), 'anything')).toEqual({ kind: 'loading' });
  });
  it('maps storage the browser blocks to loading instead of throwing', () => {
    expect(stateFromHint(() => undefined, 'loading')).toEqual({ kind: 'loading' });
  });
});
