#!/usr/bin/env bun

import { join, relative } from 'node:path';

import { Console, Effect, FileSystem, Option, Schema } from 'effect';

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
  PRODUCTION_MCP_URL,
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

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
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

type Violation = {
  readonly file: string;
  readonly line: number;
  readonly match: string;
  readonly constant: string;
};

const violationsIn = (file: string, content: string): readonly Violation[] =>
  RULES.flatMap((rule) =>
    [...content.matchAll(rule.re)].map((match) => ({
      file: toPosixPath(relative(ROOT, file)),
      line: content.slice(0, match.index).split('\n').length,
      match: match[0],
      constant: rule.constant,
    }))
  );

const scanHardcoded = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const files = (yield* Effect.forEach(SCAN_DIRS, (dir) => walkFiles(join(ROOT, dir)))).flat();
  const scanned = files.filter(
    (file) => !(isTestFile(file) || isGenerated(file) || isRulesFile(file))
  );
  const perFile = yield* Effect.forEach(scanned, (file) =>
    fs.readFileString(file).pipe(Effect.map((content) => violationsIn(file, content)))
  );
  return perFile.flat();
});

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

type Drift = { readonly file: string; readonly constant: string; readonly value: string };

const pinDrift = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const checks = PINNED.flatMap((pin) => pin.files.map((file) => ({ pin, file })));
  const drift = yield* Effect.forEach(checks, ({ pin, file }) =>
    fs
      .readFileString(join(ROOT, file))
      .pipe(
        Effect.map((content): readonly Drift[] =>
          content.includes(pin.value) ? [] : [{ file, constant: pin.constant, value: pin.value }]
        )
      )
  );
  return drift.flat();
});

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
      DEV_WEB_PORT,
      PRODUCTION_SITE_URL,
      PRODUCTION_API_URL,
      PRODUCTION_MCP_URL,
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
];

const RUST_LITERAL_RE = (name: string) =>
  new RegExp(`pub const ${name}\\s*:\\s*[^=]+=\\s*([^;]+);`);

const decodeStringArray = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Array(Schema.String))
);

const readRustLiteral = (literal: string, expected: RustValue): RustValue | undefined => {
  if (Array.isArray(expected)) {
    return Option.getOrUndefined(decodeStringArray(literal));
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

const rustDriftIn = (file: string, content: string, values: Readonly<Record<string, RustValue>>) =>
  Object.entries(values).flatMap(([name, expected]): readonly Drift[] => {
    const literal = RUST_LITERAL_RE(name).exec(content)?.[1]?.trim();
    if (literal === undefined) {
      return [{ file, constant: name, value: `${show(expected)} (no declaration found)` }];
    }
    const actual = readRustLiteral(literal, expected);
    return sameValue(actual, expected)
      ? []
      : [{ file, constant: name, value: `${show(expected)}, found ${show(actual)}` }];
  });

const rustDrift = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const perFile = yield* Effect.forEach(RUST_CONSTANTS, (rust) =>
    fs
      .readFileString(join(ROOT, rust.file))
      .pipe(Effect.map((content) => rustDriftIn(rust.file, content, rust.values)))
  );
  return perFile.flat();
});

runScript(
  Effect.gen(function* () {
    const drift = [...(yield* pinDrift), ...(yield* rustDrift)];
    if (drift.length > 0) {
      return yield* new CheckFailed({
        message: [
          'Infra drifted from @qafiyah/config:\n',
          ...drift.map(
            (d) => `  ${d.file} no longer agrees with ${d.constant} (expected ${d.value})`
          ),
          '',
          'Rule: infra files cannot import @qafiyah/config, so they are pinned to it.',
          '      Update the file to match the constant, or update PINNED in this script.',
          '',
        ].join('\n'),
      });
    }
    const violations = yield* scanHardcoded;
    if (violations.length > 0) {
      return yield* new CheckFailed({
        message: [
          'Hardcoded constants detected:\n',
          ...violations.map(
            (v) => `  ${v.file}:${v.line}  "${v.match}", use ${v.constant} from @qafiyah/config`
          ),
          '',
          'Rule: brand strings, URLs, and dev ports live in @qafiyah/config (config.ts).',
          '      Import from @qafiyah/config instead of hardcoding.',
          '',
        ].join('\n'),
      });
    }
    yield* Console.log(
      `No hardcoded centralized constants in app source; ${PINNED.length} infra pins and ${RUST_CONSTANTS.length} rust constant files agree with @qafiyah/config.`
    );
  })
);
