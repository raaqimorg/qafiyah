import { CACHE_NO_STORE } from '@/lib/server/cache';

import type { User } from './types';

export type CurrentUser = {
  readonly displayName: string | null;
  readonly avatarUrl: string | null;
};

export function currentUserResponse(user: User | undefined): Response {
  if (user === undefined) {
    return new Response(null, { status: 204, headers: { 'Cache-Control': CACHE_NO_STORE } });
  }
  const payload: CurrentUser = {
    displayName: user.displayName ?? user.email,
    avatarUrl: user.avatarUrl,
  };
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json', 'Cache-Control': CACHE_NO_STORE },
  });
}
