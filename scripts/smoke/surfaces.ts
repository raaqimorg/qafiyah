import { Result } from 'effect';

import {
  DEV_API_PORT,
  DEV_GATEWAY_PORT,
  DEV_GRAFANA_PORT,
  DEV_MCP_PORT,
  DEV_WEB_PORT,
  PRODUCTION_API_URL,
  PRODUCTION_DOMAIN,
  PRODUCTION_SITE_URL,
} from '@qafiyah/config';

export type SurfaceName = 'dev' | 'stack' | 'prod';

export const ALL_SURFACES: readonly SurfaceName[] = ['dev', 'stack', 'prod'];

export const GATEWAY_SURFACES: readonly SurfaceName[] = ['stack', 'prod'];

export type Host = 'web' | 'www' | 'api' | 'mcp';

export const STACK_STATIC_API_KEY_FULL = 'dev-stack-full';
export const STACK_STATIC_API_KEY_INTERNAL = 'dev-stack-internal';
export const STACK_STATIC_API_KEY_MCP = 'dev-stack-mcp';
export const STACK_OAUTH_STATE_SECRET = 'dev-stack-oauth-state-secret';
export const STACK_CURSOR_SECRET = 'dev-stack-cursor-secret';
export const STACK_GRAFANA_PASSWORD = 'dev-stack-grafana';

export type Surface = {
  readonly name: SurfaceName;
  readonly web: string;
  readonly api: string;
  readonly mcp: string;
  readonly gatewayPort: number;
  readonly grafana: string | null;
  readonly manageServer: boolean;
  readonly prodOnly: boolean;
};

const HOST_HEADERS: Readonly<Record<Host, string>> = {
  web: PRODUCTION_DOMAIN,
  www: `www.${PRODUCTION_DOMAIN}`,
  api: `api.${PRODUCTION_DOMAIN}`,
  mcp: `mcp.${PRODUCTION_DOMAIN}`,
};

export function hostHeader(host: Host): string {
  return HOST_HEADERS[host];
}

const SURFACES: Readonly<Record<SurfaceName, Surface>> = {
  dev: {
    name: 'dev',
    web: `http://localhost:${DEV_WEB_PORT}`,
    api: `http://localhost:${DEV_API_PORT}`,
    mcp: `http://localhost:${DEV_MCP_PORT}`,
    gatewayPort: DEV_GATEWAY_PORT,
    grafana: null,
    manageServer: true,
    prodOnly: false,
  },
  stack: {
    name: 'stack',
    web: `http://localhost:${DEV_GATEWAY_PORT}`,
    api: `http://localhost:${DEV_GATEWAY_PORT}`,
    mcp: `http://localhost:${DEV_GATEWAY_PORT}`,
    gatewayPort: DEV_GATEWAY_PORT,
    grafana: `http://localhost:${DEV_GRAFANA_PORT}`,
    manageServer: true,
    prodOnly: false,
  },
  prod: {
    name: 'prod',
    web: PRODUCTION_SITE_URL,
    api: PRODUCTION_API_URL,
    mcp: `https://mcp.${PRODUCTION_DOMAIN}`,
    gatewayPort: 443,
    grafana: null,
    manageServer: false,
    prodOnly: true,
  },
};

export const DEV_SURFACE = SURFACES.dev;

const isSurfaceName = (value: string): value is SurfaceName =>
  ALL_SURFACES.some((name) => name === value);

const FLAGS_WITH_VALUES = new Set(['--suite']);

export function positionalSurface(args: readonly string[]): string | undefined {
  return args.find(
    (arg, index) => !arg.startsWith('-') && !FLAGS_WITH_VALUES.has(args[index - 1] ?? '')
  );
}

export function resolveSurface(
  args: readonly string[],
  envSurface: string | undefined
): Result.Result<Surface, string> {
  const raw = (positionalSurface(args) ?? envSurface ?? 'dev').toLowerCase();
  return isSurfaceName(raw)
    ? Result.succeed(SURFACES[raw])
    : Result.fail(`Unknown smoke surface "${raw}", expected "dev", "stack", or "prod".`);
}
