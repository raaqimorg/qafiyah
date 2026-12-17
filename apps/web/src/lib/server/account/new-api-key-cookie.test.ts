import { describe, expect, it } from 'vitest';

import {
  clearNewApiKeyCookie,
  clearNewApiKeyCookies,
  NEW_API_KEY_COOKIE,
  readNewApiKeyCookie,
  setNewApiKeyCookie,
} from './new-api-key-cookie';

const KEY = 'qaf_aBcD1234aBcD1234aBcD1234aBcD1234';

describe('setNewApiKeyCookie', () => {
  it('is scoped to the account page of the locale that created it', () => {
    expect(setNewApiKeyCookie(KEY, 7, 'en')).toContain('Path=/en/account;');
    expect(clearNewApiKeyCookie('en')).toContain('Path=/en/account;');
  });

  it('is HttpOnly, Secure, Lax, and scoped to /account', () => {
    const cookie = setNewApiKeyCookie(KEY, 7, 'ar');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/account');
  });

  it('expires in two minutes so a stale API key cannot linger', () => {
    expect(setNewApiKeyCookie(KEY, 7, 'ar')).toContain('Max-Age=120');
  });
});

describe('readNewApiKeyCookie', () => {
  it('round trips the API key', () => {
    const cookie = setNewApiKeyCookie(KEY, 7, 'ar');
    const header = cookie.slice(0, cookie.indexOf(';'));
    expect(readNewApiKeyCookie(header, 7)).toBe(KEY);
  });

  it('finds it among other cookies', () => {
    expect(
      readNewApiKeyCookie(`theme=dark; ${NEW_API_KEY_COOKIE}=7%3A${KEY}; qafiyah_session=x`, 7)
    ).toBe(KEY);
  });

  it('returns nothing when absent, empty, or cleared', () => {
    expect(readNewApiKeyCookie('theme=dark', 7)).toBeUndefined();
    expect(readNewApiKeyCookie(null, 7)).toBeUndefined();
    expect(readNewApiKeyCookie(`${NEW_API_KEY_COOKIE}=`, 7)).toBeUndefined();
  });

  it('is not fooled by a cookie whose name merely ends with the same suffix', () => {
    expect(readNewApiKeyCookie(`not_${NEW_API_KEY_COOKIE}=${KEY}`, 7)).toBeUndefined();
  });

  it('shows the API key only to the account that created it', () => {
    const cookie = setNewApiKeyCookie(KEY, 7, 'ar');
    const header = cookie.slice(0, cookie.indexOf(';'));
    expect(readNewApiKeyCookie(header, 8)).toBeUndefined();
    expect(readNewApiKeyCookie(`${NEW_API_KEY_COOKIE}=${KEY}`, 7)).toBeUndefined();
  });

  it('returns undefined rather than throwing on a malformed percent sequence', () => {
    expect(readNewApiKeyCookie(`${NEW_API_KEY_COOKIE}=%zz`, 7)).toBeUndefined();
  });
});

describe('clearNewApiKeyCookie', () => {
  it('expires the cookie on the same path it was set', () => {
    expect(clearNewApiKeyCookie('ar')).toContain('Max-Age=0');
    expect(clearNewApiKeyCookie('ar')).toContain('Path=/account');
  });
});

describe('clearNewApiKeyCookies', () => {
  it('expires the cookie on the account page of every locale', () => {
    const cookies = clearNewApiKeyCookies();
    expect(cookies.some((cookie) => cookie.includes('Path=/account;'))).toBe(true);
    expect(cookies.some((cookie) => cookie.includes('Path=/en/account;'))).toBe(true);
    expect(cookies.every((cookie) => cookie.includes('Max-Age=0'))).toBe(true);
  });
});
