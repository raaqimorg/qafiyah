import { describe, expect, test } from 'bun:test';

import { ROOT } from '../lib/root';

import { conditionals, differentials } from './probes/http-shape';
import {
  limitBursts,
  repeatedSearches,
  strayQueryPages,
  caseSplitQueryPages,
  strayQueryRedirects,
} from './probes/page-cache';
import { anonymousBursts } from './probes/rate-limit';
import { SUITES } from './suites';
import { latencyTargets } from './suites/latency';
import { MCP_TOOL_NAMES } from './suites/mcp';
import { ALL_SURFACES, type Host, type SurfaceName } from './surfaces';
import { API, MCP, WEB } from './target';
import { TRIP_BUDGETS, TRIP_EXEMPT } from './trips';

import type { Probe } from './types';

type Target = {
  readonly host: Host;
  readonly path: string;
  readonly surfaces: readonly SurfaceName[];
};

function hostOf(url: string, host: Host | undefined): Host {
  if (host !== undefined) return host;
  if (url.startsWith(MCP)) return 'mcp';
  if (url.startsWith(API)) return 'api';
  return 'web';
}

const target = (url: string, surfaces: readonly SurfaceName[], host?: Host): Target => ({
  host: hostOf(url, host),
  path: new URL(url).pathname,
  surfaces,
});

function surfacesOf(probe: Probe): readonly SurfaceName[] {
  if (probe.surfaces) return probe.surfaces;
  if (probe.devOnly) return ['dev'];
  if (probe.prodOnly) return ['prod'];
  return ALL_SURFACES;
}

const TARGETS: readonly Target[] = [
  ...SUITES.flatMap((suite) =>
    suite.probes.map((probe) => target(probe.url, surfacesOf(probe), probe.host))
  ),
  ...differentials.flatMap((diff) => [target(diff.a, ALL_SURFACES), target(diff.b, ALL_SURFACES)]),
  ...conditionals.map((conditional) => target(conditional.url, conditional.surfaces)),
  ...latencyTargets.map((latency) => target(latency.url, ALL_SURFACES)),
  ...[...strayQueryPages, ...caseSplitQueryPages, ...strayQueryRedirects, ...repeatedSearches].map(
    (page) => target(page.url, ['stack'])
  ),
  ...limitBursts.map((burst) => target(burst.url, ['stack'], burst.host)),
  ...anonymousBursts.map((burst) => target(burst.url, ['prod'])),
];

const pathsOn = (host: Host): readonly string[] =>
  TARGETS.filter((t) => t.host === host).map((t) => t.path);

const escape = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

function covered(paths: readonly string[], pattern: string): boolean {
  const regex = new RegExp(`^${pattern}$`);
  return paths.some((path) => regex.test(path));
}

type OpenApi = { readonly paths: Readonly<Record<string, unknown>> };

const openApi = (await Bun.file(
  `${ROOT}/apps/api/generated/openapi/openapi.json`
).json()) as OpenApi;

const API_ROUTE_FILES = [
  ['apps/api/src/features/site/handlers.rs', ''],
  ['apps/api/src/features/site/spec.rs', '/v1'],
  ['apps/api/src/features/short_links/handlers.rs', '/v1'],
  ['apps/api/src/features/poems/handlers.rs', '/v1'],
] as const;

async function apiRoutes(): Promise<readonly string[]> {
  const sources = await Promise.all(
    API_ROUTE_FILES.map(async ([file, prefix]) => ({
      prefix,
      source: await Bun.file(`${ROOT}/${file}`).text(),
    }))
  );
  const constants = new Map<string, string>();
  for (const { source } of sources) {
    for (const match of source.matchAll(/const ([A-Z][A-Z0-9_]*): &str = "([^"]*)";/g)) {
      if (match[1] !== undefined && match[2] !== undefined) constants.set(match[1], match[2]);
    }
  }
  const routes: string[] = [];
  for (const { prefix, source } of sources) {
    for (const match of source.matchAll(/\.route\(\s*(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))/g)) {
      const route = match[1] ?? constants.get(match[2] ?? '') ?? `unresolved ${match[2] ?? ''}`;
      routes.push(route === '/' && prefix !== '' ? prefix : `${prefix}${route}`);
    }
  }
  return routes;
}

function pagePattern(file: string): string {
  const route = file
    .replace(/\.(astro|ts)$/, '')
    .split('/')
    .map((part) => {
      if (/^\[\.\.\.[^\]]+\]$/.test(part)) return '.+';
      return part
        .split(/(\[[^\]]+\])/)
        .map((piece) => (/^\[[^\]]+\]$/.test(piece) ? '[^/]+' : escape(piece)))
        .join('');
    })
    .join('/')
    .replace(/(^|\/)index$/, '');
  return route === '' ? '/' : `/${route}`;
}

const MCP_ROUTE_FILES = ['apps/mcp/src/lib.rs', 'apps/mcp/src/well_known.rs'] as const;

async function mcpRoutes(): Promise<readonly string[]> {
  const routes: string[] = [];
  for (const file of MCP_ROUTE_FILES) {
    const source = await Bun.file(`${ROOT}/${file}`).text();
    const body = source.split(/#\[cfg\(test\)\]\s*mod tests/)[0] ?? '';
    for (const match of body.matchAll(/\.route(?:_service)?\(\s*"([^"]+)"/g)) {
      if (match[1] !== undefined) routes.push(match[1]);
    }
  }
  return routes;
}

async function pageFiles(): Promise<readonly string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob('**/*.{astro,ts}').scan(`${ROOT}/apps/web/src/pages`)) {
    if (!file.endsWith('.test.ts')) files.push(file);
  }
  return files.toSorted();
}

async function mcpTools(): Promise<readonly string[]> {
  const names: string[] = [];
  for await (const file of new Bun.Glob('*.rs').scan(`${ROOT}/apps/mcp/src/tools`)) {
    const source = await Bun.file(`${ROOT}/apps/mcp/src/tools/${file}`).text();
    for (const match of source.matchAll(/#\[tool\([\s\S]*?\)\]\s*pub\(super\) async fn (\w+)/g)) {
      if (match[1] !== undefined) names.push(match[1]);
    }
  }
  return names.toSorted();
}

type Location = {
  readonly host: Host;
  readonly modifier: '=' | '^~' | '~' | '~*' | '' | '@';
  readonly argument: string;
  readonly line: number;
};

type Server = { readonly host: Host; readonly line: number };

const SERVER_HOSTS: Readonly<Record<string, Host>> = {
  'www.qafiyah.com': 'www',
  'api.qafiyah.com': 'api',
  'mcp.qafiyah.com': 'mcp',
  'qafiyah.com': 'web',
};

function parseNginx(source: string): {
  readonly servers: readonly Server[];
  readonly locations: readonly Location[];
} {
  const servers: { host: Host; line: number }[] = [];
  const locations: Location[] = [];
  for (const [index, raw] of source.split('\n').entries()) {
    const line = raw.trim();
    if (/^server\s*\{/.test(line)) servers.push({ host: 'web', line: index + 1 });
    const name = /^server_name\s+(\S+);/.exec(line)?.[1];
    const current = servers.at(-1);
    if (name !== undefined && current !== undefined) current.host = SERVER_HOSTS[name] ?? 'web';
    const location = /^location\s+(?:(=|\^~|~\*|~)\s+)?("[^"]+"|\S+)\s*\{/.exec(line);
    if (location !== null && current !== undefined) {
      const argument = (location[2] ?? '').replaceAll(/^"|"$/g, '');
      const modifier = argument.startsWith('@')
        ? '@'
        : ((location[1] ?? '') as Location['modifier']);
      locations.push({ host: current.host, modifier, argument, line: index + 1 });
    }
  }
  return { servers, locations };
}

function selectLocation(locations: readonly Location[], path: string): Location | undefined {
  const exact = locations.find((l) => l.modifier === '=' && l.argument === path);
  if (exact !== undefined) return exact;
  const prefixes = locations
    .filter((l) => (l.modifier === '' || l.modifier === '^~') && path.startsWith(l.argument))
    .toSorted((a, b) => b.argument.length - a.argument.length);
  const longest = prefixes[0];
  if (longest?.modifier === '^~') return longest;
  const regex = locations.find(
    (l) =>
      (l.modifier === '~' || l.modifier === '~*') &&
      new RegExp(l.argument, l.modifier === '~*' ? 'i' : '').test(path)
  );
  return regex ?? longest;
}

const NAMED_LOCATIONS_REACHED_ELSEWHERE: Readonly<Record<string, string>> = {
  'web @astro': 'the fallback of every page location, so every page probe reaches it',
  'web @rate_limited': 'the 429 page, reached by the limited web bursts in probes/page-cache.ts',
  'api @rate_limited': 'the 429 page, reached by the limited api burst in probes/page-cache.ts',
  'mcp @rate_limited': 'the 429 page, reached by the limited MCP burst in probes/page-cache.ts',
  'web @earlier_assets':
    "serves the previous build's assets after a deploy; a stack run has no previous build, so the missing-asset probe covers only its fall-through",
};

describe('smoke coverage', () => {
  test('every OpenAPI path has a probe', () => {
    const paths = pathsOn('api');
    const missing = Object.keys(openApi.paths).filter(
      (path) => !covered(paths, `/v1${escape(path).replaceAll(/\\\{[^}]+\\\}/g, '[^/]+')}`)
    );
    expect(missing).toEqual([]);
  });

  test('every API route outside OpenAPI has a probe', async () => {
    const paths = pathsOn('api');
    const routes = await apiRoutes();
    expect(routes.length).toBeGreaterThan(5);
    expect(routes.filter((route) => !covered(paths, escape(route)))).toEqual([]);
  });

  test('every web page file has a probe', async () => {
    const paths = pathsOn('web');
    const files = await pageFiles();
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((file) => !covered(paths, pagePattern(file)))).toEqual([]);
  });

  test('every web page file has a round-trip budget or a reason it has none', async () => {
    const budgeted = TRIP_BUDGETS.filter((budget) => budget.host === 'web').map(
      (budget) => new URL(budget.path, 'http://x').pathname
    );
    const missing = (await pageFiles()).filter(
      (file) => TRIP_EXEMPT[file] === undefined && !covered(budgeted, pagePattern(file))
    );
    expect(missing).toEqual([]);
  });

  test('every page that has an English twin has an English probe', async () => {
    const paths = pathsOn('web');
    const pages = (await pageFiles()).filter(
      (file) => file.endsWith('.astro') && !['404.astro', '500.astro'].includes(file)
    );
    const missing = pages.filter((file) => {
      const pattern = pagePattern(file);
      return !covered(paths, pattern === '/' ? '/en' : `/en${pattern}`);
    });
    expect(missing).toEqual([]);
  });

  test('every MCP route has a probe', async () => {
    const paths = pathsOn('mcp');
    const routes = await mcpRoutes();
    expect(routes).toContain('/mcp');
    expect(routes.filter((route) => !covered(paths, escape(route)))).toEqual([]);
  });

  test('every MCP tool has a probe', async () => {
    const tools = await mcpTools();
    expect(tools).toEqual(MCP_TOOL_NAMES.toSorted());
    const called = new Set(
      SUITES.flatMap((suite) => suite.probes).flatMap(
        (probe) =>
          /"method":"tools\/call","params":\{"name":"(\w+)"/.exec(probe.body ?? '')?.[1] ?? []
      )
    );
    expect(tools.filter((tool) => !called.has(tool))).toEqual([]);
  });

  test('every nginx server and location is reached by a probe through the gateway', async () => {
    const { servers, locations } = parseNginx(await Bun.file(`${ROOT}/apps/web/nginx.conf`).text());
    const gateway = TARGETS.filter((t) => t.surfaces.includes('stack'));
    const unreachedServers = servers.filter(
      (server) => !gateway.some((t) => t.host === server.host)
    );
    expect(unreachedServers).toEqual([]);
    const reached = new Set<Location>();
    for (const t of gateway) {
      const selected = selectLocation(
        locations.filter((l) => l.host === t.host && l.modifier !== '@'),
        t.path
      );
      if (selected !== undefined) reached.add(selected);
    }
    const unreached = locations
      .filter((l) =>
        l.modifier === '@'
          ? !(`${l.host} ${l.argument}` in NAMED_LOCATIONS_REACHED_ELSEWHERE)
          : !reached.has(l)
      )
      .map((l) => `${l.host} line ${l.line}: location ${l.modifier} ${l.argument}`);
    expect(locations.length).toBeGreaterThan(15);
    const limitedHosts = new Set(
      limitBursts
        .filter((b) => b.expect === 'limited')
        .map((b) => b.host ?? hostOf(b.url, undefined))
    );
    const unbacked = Object.keys(NAMED_LOCATIONS_REACHED_ELSEWHERE)
      .filter((key) => key.endsWith(' @rate_limited'))
      .map((key) => key.split(' ')[0] as Host)
      .filter((host) => !limitedHosts.has(host));
    expect(unbacked).toEqual([]);
    expect(unreached).toEqual([]);
  });

  test('the gateway web host is reached from the stack surface', () => {
    expect(pathsOn('web').length).toBeGreaterThan(0);
    expect(WEB).not.toBe(API);
  });
});
