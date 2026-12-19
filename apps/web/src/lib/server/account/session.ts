import { accountFetch } from '@/lib/server/account/client';

import type { User } from './types';

export const SESSION_COOKIE = 'qafiyah_session';

export function sessionCookieAttributes(maxAgeSeconds: number): string {
  return `Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function readSessionId(cookieHeader: string | null): string | undefined {
  if (cookieHeader === null || cookieHeader === '') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=') || undefined;
  }
  return undefined;
}

const UNKNOWN_SESSION_STATUS = 401;

export type SessionLookup =
  | { readonly kind: 'signed-in'; readonly user: User }
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'unavailable' };

export async function lookUpSession(cookieHeader: string | null): Promise<SessionLookup> {
  const id = readSessionId(cookieHeader);
  if (id === undefined) return { kind: 'anonymous' };
  const result = await accountFetch<User>('/sessions/resolve', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
  if (result.ok) {
    return result.value === undefined
      ? { kind: 'anonymous' }
      : { kind: 'signed-in', user: result.value };
  }
  return result.status === UNKNOWN_SESSION_STATUS ? { kind: 'anonymous' } : { kind: 'unavailable' };
}

export async function findUserBySession(cookieHeader: string | null): Promise<User | undefined> {
  const lookup = await lookUpSession(cookieHeader);
  return lookup.kind === 'signed-in' ? lookup.user : undefined;
}
