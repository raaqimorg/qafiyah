import { describe, expect, it } from 'vitest';

import {
  clearNewKeyCookie,
  clearNewKeyCookies,
  NEW_KEY_COOKIE,
  readNewKeyCookie,
  setNewKeyCookie,
} from './new-api-key-cookie';

const KEY = 'qaf_aBcD1234aBcD1234aBcD1234aBcD1234';

describe('setNewKeyCookie', () => {
  it('is scoped to the account page of the language that created it', () => {
    expect(setNewKeyCookie(KEY, 7, 'en')).toContain('Path=/en/account;');
    expect(clearNewKeyCookie('en')).toContain('Path=/en/account;');
  });

  it('is HttpOnly, Secure, Lax, and scoped to /account', () => {
    const cookie = setNewKeyCookie(KEY, 7, 'ar');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/account');
  });

  it('expires in two minutes so a stale key cannot linger', () => {
    expect(setNewKeyCookie(KEY, 7, 'ar')).toContain('Max-Age=120');
  });
});

describe('readNewKeyCookie', () => {
  it('round trips the key', () => {
    const cookie = setNewKeyCookie(KEY, 7, 'ar');
    const header = cookie.slice(0, cookie.indexOf(';'));
    expect(readNewKeyCookie(header, 7)).toBe(KEY);
  });

  it('finds it among other cookies', () => {
    expect(readNewKeyCookie(`theme=dark; ${NEW_KEY_COOKIE}=7%3A${KEY}; qaf_session=x`, 7)).toBe(
      KEY
    );
  });

  it('returns nothing when absent, empty, or cleared', () => {
    expect(readNewKeyCookie('theme=dark', 7)).toBeUndefined();
    expect(readNewKeyCookie(null, 7)).toBeUndefined();
    expect(readNewKeyCookie(`${NEW_KEY_COOKIE}=`, 7)).toBeUndefined();
  });

  it('is not fooled by a cookie whose name merely ends with the same suffix', () => {
    expect(readNewKeyCookie(`not_${NEW_KEY_COOKIE}=${KEY}`, 7)).toBeUndefined();
  });

  it('shows the key only to the account that created it', () => {
    const cookie = setNewKeyCookie(KEY, 7, 'ar');
    const header = cookie.slice(0, cookie.indexOf(';'));
    expect(readNewKeyCookie(header, 8)).toBeUndefined();
    expect(readNewKeyCookie(`${NEW_KEY_COOKIE}=${KEY}`, 7)).toBeUndefined();
  });

  it('returns undefined rather than throwing on a malformed percent sequence', () => {
    expect(readNewKeyCookie(`${NEW_KEY_COOKIE}=%zz`, 7)).toBeUndefined();
  });
});

describe('clearNewKeyCookie', () => {
  it('expires the cookie on the same path it was set', () => {
    expect(clearNewKeyCookie('ar')).toContain('Max-Age=0');
    expect(clearNewKeyCookie('ar')).toContain('Path=/account');
  });
});

describe('clearNewKeyCookies', () => {
  it('expires the cookie on the account page of every language', () => {
    const cookies = clearNewKeyCookies();
    expect(cookies.some((cookie) => cookie.includes('Path=/account;'))).toBe(true);
    expect(cookies.some((cookie) => cookie.includes('Path=/en/account;'))).toBe(true);
    expect(cookies.every((cookie) => cookie.includes('Max-Age=0'))).toBe(true);
  });
});
