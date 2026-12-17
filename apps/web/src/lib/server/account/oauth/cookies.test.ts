import { describe, expect, it } from 'vitest';

import { readStateCookie, stateCookieAttributes } from './cookies';

const STATE_COOKIE_NAME = 'qafiyah_oauth_state';

describe('stateCookieAttributes', () => {
  it('is HttpOnly, Secure, Lax, scoped to /auth, and expires in ten minutes', () => {
    const attributes = stateCookieAttributes();
    expect(attributes).toContain('Path=/auth');
    expect(attributes).toContain('HttpOnly');
    expect(attributes).toContain('Secure');
    expect(attributes).toContain('SameSite=Lax');
    expect(attributes).toContain('Max-Age=600');
  });
});

describe('readStateCookie', () => {
  it('finds the state cookie among others', () => {
    expect(readStateCookie(`theme=dark; ${STATE_COOKIE_NAME}=st8; other=1`)).toBe('st8');
  });

  it('returns nothing when absent, empty, or malformed', () => {
    expect(readStateCookie('theme=dark')).toBeUndefined();
    expect(readStateCookie('')).toBeUndefined();
    expect(readStateCookie(null)).toBeUndefined();
    expect(readStateCookie(`not_${STATE_COOKIE_NAME}=st8`)).toBeUndefined();
  });
});
