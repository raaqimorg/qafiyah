#!/usr/bin/env bun

import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  API_KEY_HEADER,
  API_RANDOM_POEM_PATH,
  API_V1_PREFIX,
  CLOUDFLARE_CONNECTING_IP_HEADER,
  DEV_API_PORT,
  DEV_GRAFANA_PORT,
  DEV_MCP_PORT,
  DEV_POSTGRES_PORT,
  DEV_WEB_PORT,
  MAX_SEARCH_RESULT_COUNT,
  GITHUB_URL,
  MAX_ACTIVE_API_KEYS_PER_USER,
  MAX_FILTER_VALUE_COUNT,
  MAX_SEARCH_QUERY_LENGTH,
  MAX_SHARE_TEXT_LENGTH,
  POEMS_PER_PAGE,
  POETS_PER_PAGE,
  PRODUCTION_API_URL,
  PRODUCTION_DOMAIN,
  PRODUCTION_SITE_URL,
  RAAQIM_URL,
  SECONDS_PER_HOUR,
  SECURITY_EMAIL,
  SEARCH_POEMS_PER_PAGE,
  SEARCH_SECTIONS,
  SEARCH_POETS_PER_PAGE,
  POEM_SLUGS_PER_PAGE,
  POET_SLUGS_PER_PAGE,
  TELEGRAM_URL,
  CLIENT_IP_HEADER,
  X_SHARE_INTENT_URL,
  X_PROFILE_URL,
} from '@qafiyah/config';

import { ROOT } from '../lib/root';
import { toPosixPath, walkFiles } from '../lib/walk';

const SCAN_DIRS = ['apps/web/src', 'scripts'];

const TEST_FILE_RE = /\.(test|spec)\.[tj]sx?$/;

const isGenerated = (path: string): boolean => path.endsWith('.gen.ts');

const isTestFile = (path: string): boolean =>
  TEST_FILE_RE.test(path) || path.endsWith('test-schemas.ts') || path.endsWith('test-utils.ts');

const isRulesFile = (path: string): boolean => path.endsWith('check/constants.ts');

const RULES: readonly { re: RegExp; name: string; constant: string }[] = [
  {
    re: /qafiyah\.com/g,
    name: 'production domain',
    constant: 'PRODUCTION_DOMAIN / PRODUCTION_SITE_URL / PRODUCTION_API_URL',
  },
  { re: /localhost:4321\b/g, name: 'dev web URL', constant: 'DEV_WEB_PORT' },
  { re: /localhost:8787\b/g, name: 'dev API URL', constant: 'DEV_API_PORT' },
  { re: /\bport\s*[:=]\s*4321\b/g, name: 'dev web port', constant: 'DEV_WEB_PORT' },
  { re: /\bport\s*[:=]\s*8787\b/g, name: 'dev API port', constant: 'DEV_API_PORT' },
  { re: /localhost:5434\b/g, name: 'dev Postgres URL', constant: 'DEV_POSTGRES_PORT' },
  { re: /\bport\s*[:=]\s*5434\b/g, name: 'dev Postgres port', constant: 'DEV_POSTGRES_PORT' },
];

type Violation = { file: string; line: number; match: string; name: string; constant: string };

const violations: Violation[] = [];

for (const dir of SCAN_DIRS) {
  const abs = join(ROOT, dir);
  for (const file of walkFiles(abs)) {
    if (isTestFile(file) || isGenerated(file) || isRulesFile(file)) continue;
    const content = readFileSync(file, 'utf8');
    for (const rule of RULES) {
      for (const match of content.matchAll(rule.re)) {
        const line = content.slice(0, match.index ?? 0).split('\n').length;
        violations.push({
          file: toPosixPath(relative(ROOT, file)),
          line,
          match: match[0],
          name: rule.name,
          constant: rule.constant,
        });
      }
    }
  }
}

const PINNED: readonly { constant: string; value: string; files: readonly string[] }[] = [
  {
    constant: 'DEV_WEB_PORT',
    value: String(DEV_WEB_PORT),
    files: ['apps/web/nginx.conf', 'apps/web/astro.config.mjs'],
  },
  {
    constant: 'DEV_API_PORT',
    value: String(DEV_API_PORT),
    files: ['apps/web/nginx.conf', 'docker-compose.yml'],
  },
  {
    constant: 'DEV_MCP_PORT',
    value: String(DEV_MCP_PORT),
    files: ['apps/web/nginx.conf', 'docker-compose.yml'],
  },
  {
    constant: 'DEV_POSTGRES_PORT',
    value: String(DEV_POSTGRES_PORT),
    files: ['docker-compose.dev.yml'],
  },
  {
    constant: 'DEV_GRAFANA_PORT',
    value: String(DEV_GRAFANA_PORT),
    files: ['docker-compose.dev.yml'],
  },
  {
    constant: 'API_RANDOM_POEM_PATH',
    value: `route("${API_RANDOM_POEM_PATH.slice(API_V1_PREFIX.length)}"`,
    files: ['apps/api/src/features/poems/handlers.rs'],
  },
  {
    constant: 'API_RANDOM_POEM_PATH',
    value: `'${API_RANDOM_POEM_PATH.slice(API_V1_PREFIX.length + 1)}'`,
    files: ['apps/web/src/lib/api/proxy/allowlist.ts'],
  },
  {
    constant: 'PRODUCTION_DOMAIN',
    value: PRODUCTION_DOMAIN,
    files: ['docker-compose.yml', 'scripts/deploy/vps.sh'],
  },
  {
    constant: 'PRODUCTION_SITE_URL',
    value: PRODUCTION_SITE_URL,
    files: ['apps/web/astro.config.mjs'],
  },
  {
    constant: 'CLIENT_IP_HEADER',
    value: `proxy_set_header ${CLIENT_IP_HEADER} $remote_addr;`,
    files: ['apps/web/nginx.conf'],
  },
];

type Drift = { file: string; constant: string; value: string };

const drift: Drift[] = [];

for (const pin of PINNED) {
  for (const file of pin.files) {
    const content = readFileSync(join(ROOT, file), 'utf8');
    if (!content.includes(pin.value)) {
      drift.push({ file, constant: pin.constant, value: pin.value });
    }
  }
}

type RustValue = number | string | readonly string[];

const RUST_CONSTANTS: readonly {
  readonly file: string;
  readonly values: Readonly<Record<string, RustValue>>;
}[] = [
  {
    file: 'apps/api/src/lib.rs',
    values: {
      API_V1_PREFIX,
    },
  },
  {
    file: 'apps/api/src/features/poems/service.rs',
    values: {
      POEMS_PER_PAGE,
      MAX_SHARE_TEXT_LENGTH,
    },
  },
  {
    file: 'apps/api/src/features/poems/handlers.rs',
    values: {
      POEM_SLUGS_PER_PAGE,
    },
  },
  {
    file: 'apps/api/src/features/poets/handlers.rs',
    values: {
      POET_SLUGS_PER_PAGE,
    },
  },
  {
    file: 'apps/api/src/features/poets/service.rs',
    values: {
      POETS_PER_PAGE,
    },
  },
  {
    file: 'apps/api/src/http/extract.rs',
    values: {
      MAX_FILTER_VALUE_COUNT,
      MAX_SEARCH_QUERY_LENGTH,
    },
  },
  {
    file: 'apps/api/src/http/client_ip.rs',
    values: {
      CLOUDFLARE_CONNECTING_IP_HEADER,
    },
  },
  {
    file: 'apps/api/src/features/search/service.rs',
    values: {
      SEARCH_POEMS_PER_PAGE,
      SEARCH_POETS_PER_PAGE,
    },
  },
  {
    file: 'apps/api/src/features/search/types.rs',
    values: {
      SEARCH_SECTIONS,
      MAX_SEARCH_RESULT_COUNT,
    },
  },
  {
    file: 'apps/api/src/features/accounts/api_keys/service.rs',
    values: {
      API_KEY_HEADER,
      MAX_ACTIVE_API_KEYS_PER_USER,
    },
  },
  {
    file: 'apps/api/src/features/short_links/handlers.rs',
    values: {
      X_PROFILE_URL,
      TELEGRAM_URL,
      GITHUB_URL,
      RAAQIM_URL,
      X_SHARE_INTENT_URL,
    },
  },
  {
    file: 'apps/api/src/features/site/handlers.rs',
    values: {
      PRODUCTION_SITE_URL,
      PRODUCTION_API_URL,
      SECURITY_EMAIL,
    },
  },
  {
    file: 'apps/api/src/rate_limit/buckets.rs',
    values: {
      SECONDS_PER_HOUR,
    },
  },
  {
    file: 'apps/mcp/src/config.rs',
    values: {
      DEV_MCP_PORT,
    },
  },
  {
    file: 'apps/mcp/src/api.rs',
    values: {
      API_V1_PREFIX,
      API_KEY_HEADER,
    },
  },
  {
    file: 'apps/mcp/src/client_ip.rs',
    values: {
      CLOUDFLARE_CONNECTING_IP_HEADER,
    },
  },
  {
    file: 'apps/mcp/src/tools/results.rs',
    values: {
      PRODUCTION_SITE_URL,
    },
  },
];

const RUST_LITERAL_RE = (name: string) =>
  new RegExp(`pub const ${name}\\s*:\\s*[^=]+=\\s*([^;]+);`);

const readRustLiteral = (literal: string, expected: RustValue): RustValue | undefined => {
  if (Array.isArray(expected)) {
    try {
      const parsed: unknown = JSON.parse(literal);
      return Array.isArray(parsed) ? (parsed as readonly string[]) : undefined;
    } catch {
      return undefined;
    }
  }
  return typeof expected === 'string'
    ? literal.replace(/^"(.*)"$/s, '$1')
    : Number(literal.replaceAll('_', ''));
};

const show = (value: RustValue | undefined): string =>
  Array.isArray(value) ? JSON.stringify(value) : String(value);

const sameValue = (actual: RustValue | undefined, expected: RustValue): boolean =>
  Array.isArray(expected)
    ? JSON.stringify(actual) === JSON.stringify(expected)
    : actual === expected;

for (const rust of RUST_CONSTANTS) {
  const content = readFileSync(join(ROOT, rust.file), 'utf8');
  for (const [name, expected] of Object.entries(rust.values)) {
    const declaration = RUST_LITERAL_RE(name).exec(content);
    const literal = declaration?.[1]?.trim();
    if (literal === undefined) {
      drift.push({
        file: rust.file,
        constant: name,
        value: `${show(expected)} (no declaration found)`,
      });
      continue;
    }
    const actual = readRustLiteral(literal, expected);
    if (!sameValue(actual, expected)) {
      drift.push({
        file: rust.file,
        constant: name,
        value: `${show(expected)}, found ${show(actual)}`,
      });
    }
  }
}

if (drift.length > 0) {
  console.error('Infra drifted from @qafiyah/config:\n');
  for (const d of drift) {
    console.error(`  ${d.file} no longer agrees with ${d.constant} (expected ${d.value})`);
  }
  console.error(
    [
      '',
      'Rule: infra files cannot import @qafiyah/config, so they are pinned to it.',
      '      Update the file to match the constant, or update PINNED in this script.',
      '',
    ].join('\n')
  );
  process.exit(1);
}

if (violations.length > 0) {
  console.error('Hardcoded constants detected:\n');
  for (const violation of violations) {
    console.error(
      `  ${violation.file}:${violation.line}  "${violation.match}", use ${violation.constant} from @qafiyah/config`
    );
  }
  console.error(
    [
      '',
      'Rule: brand strings, URLs, and dev ports live in @qafiyah/config (config.ts).',
      '      Import from @qafiyah/config instead of hardcoding.',
      '',
    ].join('\n')
  );
  process.exit(1);
}

console.log(
  `No hardcoded centralized constants in app source; ${PINNED.length} infra pins and ${RUST_CONSTANTS.length} rust constant files agree with @qafiyah/config.`
);
