export const SIGNED_IN_HINT_COOKIE = 'qaf_viewer';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function viewerHintCookie(signedIn: boolean): string {
  const value = signedIn ? '1' : '';
  const maxAge = signedIn ? SESSION_MAX_AGE_SECONDS : 0;
  return `${SIGNED_IN_HINT_COOKIE}=${value}; Path=/; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
