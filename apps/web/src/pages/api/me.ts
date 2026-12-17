import { viewerResponse } from '@/lib/server/account/current-user-response';
import { resolveViewer } from '@/lib/server/account/session';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ request }) =>
  viewerResponse(await resolveViewer(request.headers.get('cookie')));
