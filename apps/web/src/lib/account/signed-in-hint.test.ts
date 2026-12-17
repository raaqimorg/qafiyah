import { describe, expect, it } from 'vitest';

import { signedInHintCookie } from './signed-in-hint';

describe('signedInHintCookie', () => {
  it('sets the hint to 1 for the session lifetime when signed in', () => {
    const cookie = signedInHintCookie(true);
    expect(cookie).toContain('qafiyah_signed_in=1');
    expect(cookie).toContain('Max-Age=2592000');
  });

  it('clears the hint when signed out', () => {
    const cookie = signedInHintCookie(false);
    expect(cookie).toContain('qafiyah_signed_in=');
    expect(cookie).toContain('Max-Age=0');
  });

  it('is Secure and Lax but not HttpOnly, so client code can read it', () => {
    const cookie = signedInHintCookie(true);
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('HttpOnly');
  });
});
