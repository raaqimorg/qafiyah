import { currentUserResponse } from '@/lib/server/account/current-user-response';
import { findUserBySession } from '@/lib/server/account/session';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ request }) =>
  currentUserResponse(await findUserBySession(request.headers.get('cookie')));
