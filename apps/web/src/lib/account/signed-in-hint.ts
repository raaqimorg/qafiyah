export const SIGNED_IN_HINT_COOKIE = 'qafiyah_signed_in';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function signedInHintCookie(isSignedIn: boolean): string {
  const value = isSignedIn ? '1' : '';
  const maxAge = isSignedIn ? SESSION_MAX_AGE_SECONDS : 0;
  return `${SIGNED_IN_HINT_COOKIE}=${value}; Path=/; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
