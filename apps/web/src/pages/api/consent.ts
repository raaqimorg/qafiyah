import { needsConsent } from '@/lib/analytics/consent';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = ({ request }) =>
  Response.json(
    { required: needsConsent(request.headers.get('cf-ipcountry')) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
