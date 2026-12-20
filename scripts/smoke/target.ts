import { Result } from 'effect';

import { API_KEY_HEADER, API_V1_PREFIX } from '@qafiyah/config';

import {
  DEV_SURFACE,
  hostHeader,
  resolveSurface,
  STACK_STATIC_API_KEY_FULL,
  STACK_STATIC_API_KEY_INTERNAL,
  STACK_STATIC_API_KEY_MCP,
  STACK_GRAFANA_PASSWORD,
  STACK_OAUTH_STATE_SECRET,
  STACK_CURSOR_SECRET,
  type Surface,
} from './surfaces';

export {
  STACK_STATIC_API_KEY_FULL,
  STACK_STATIC_API_KEY_INTERNAL,
  STACK_STATIC_API_KEY_MCP,
  STACK_GRAFANA_PASSWORD,
  STACK_OAUTH_STATE_SECRET,
  STACK_CURSOR_SECRET,
};

export const SURFACE_SELECTION = resolveSurface(
  process.argv.slice(2),
  process.env['SMOKE_SURFACE']
);

export const SURFACE: Surface = Result.getOrElse(SURFACE_SELECTION, () => DEV_SURFACE);

export const WEB = SURFACE.web;
export const API = SURFACE.api;
export const MCP = SURFACE.mcp;
export const SEARCH = `${API}${API_V1_PREFIX}/search`;
export const VERIFIED_BOT_HEADER = 'X-Verified-Bot';

function resolveApiKey(): string | undefined {
  const fromProcess = process.env['SMOKE_API_KEY'] ?? process.env['STATIC_API_KEY_FULL'];
  if (fromProcess !== undefined && fromProcess !== '') return fromProcess;
  if (SURFACE.name === 'stack') return STACK_STATIC_API_KEY_FULL;
  return undefined;
}

export const API_KEY = resolveApiKey();

function parseConcurrency(fallback: number): number {
  const raw = process.env['SMOKE_CONCURRENCY'];
  const n = raw === undefined || raw === '' ? Number.NaN : Number(raw);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 64) : fallback;
}

export const CONCURRENCY = parseConcurrency(SURFACE.name === 'prod' ? 1 : 8);

export const POEMS_LIST = `${API}${API_V1_PREFIX}/poems`;
export const RANDOM_POEM = `${API}${API_V1_PREFIX}/poems/random`;
export const POEM_DETAIL = (slug: string): string => `${API}${API_V1_PREFIX}/poems/${slug}`;
export const OPENAPI_SPEC = `${API}${API_V1_PREFIX}/openapi.json`;

export function authHeaders(url: string): Readonly<Record<string, string>> | undefined {
  if (API_KEY && url.startsWith(API)) return { [API_KEY_HEADER]: API_KEY };
  return undefined;
}

export { hostHeader };
