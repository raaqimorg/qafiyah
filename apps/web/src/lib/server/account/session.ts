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

export async function findUserBySession(cookieHeader: string | null): Promise<User | undefined> {
  const id = readSessionId(cookieHeader);
  if (id === undefined) return undefined;
  const result = await accountFetch<User>('/sessions/resolve', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
  if (!result.ok || result.value === undefined) return undefined;
  return result.value;
}
