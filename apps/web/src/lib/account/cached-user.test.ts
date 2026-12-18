import { describe, expect, it } from 'vitest';

import { CACHED_USER_STORAGE_KEY } from '@/lib/account/cached-user';

import { getInitial, readCachedUser, showUser } from './cached-user';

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

describe('showUser', () => {
  const user = {
    displayName: ' huda ',
    avatarUrl: null,
    avatarData: null,
    avatarFetchedAt: null,
    avatarFailedAt: null,
  };

  function dataset(): DOMStringMap {
    return {};
  }

  function root() {
    const properties = new Map<string, string>([['--user-avatar', 'url("old")']]);
    return {
      properties,
      dataset: dataset(),
      style: {
        setProperty: (name: string, value: string | null) => {
          properties.set(name, value ?? '');
        },
        removeProperty: (name: string) => {
          properties.delete(name);
          return '';
        },
      },
    };
  }

  it('draws the initial when the user has no avatar, and marks the page signed in', () => {
    const target = root();
    showUser(target, user);
    expect(Object.fromEntries(target.properties)).toEqual({ '--user-initial': '"H"' });
    expect(target.dataset['user']).toBe('signed-in');
  });

  it('draws the avatar in place of the initial when one is cached', () => {
    const target = root();
    showUser(target, { ...user, avatarData: 'data:image/webp;base64,AAAA' });
    expect(Object.fromEntries(target.properties)).toEqual({
      '--user-avatar': 'url("data:image/webp;base64,AAAA")',
    });
  });
});
