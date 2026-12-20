#!/usr/bin/env bun

import { join } from 'node:path';

import {
  Clock,
  Console,
  Duration,
  Effect,
  Fiber,
  FileSystem,
  Option,
  Ref,
  Result,
  Stream,
} from 'effect';
import { Command, Flag } from 'effect/cli';

import { DEV_API_PORT, DEV_MCP_PORT } from '@qafiyah/config';

import { capture } from '../lib/command';
import { CommandFailed, UsageError } from '../lib/errors';
import { parseJsonObject } from '../lib/json';
import { bold, cyan, dim, green, magenta, red, yellow } from '../lib/paint';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { checkPrerequisites } from './doctor-env';
import { blocksDev, formatReport } from './doctor-report';
import { dumpChoice, holdsDump, SAMPLE_DUMP } from './dump-stage';
import {
  cargoProgress,
  composeProgress,
  imageBuildProgress,
  indexerProgress,
  textLines,
} from './progress';
import { serviceUrls } from './service-urls';
import { type Env, type LineHandler, spawnPiped, startWatched, waitReady } from './services';
import { say, startStage, timeSince } from './terminal';

import type { ChildProcessSpawner } from 'effect/process';

const DB_LOG_POLL_MS = 2000;

const stageFailed = (label: string, code: number, output: string) =>
  new CommandFailed({
    message: output === '' ? `${label} exited with code ${code}` : output,
    command: label,
    exitCode: code,
  });

const SERVICE_FAILURE_STAGES = new Set([
  'env',
  'runtime',
  'boot_database',
  'boot_api_client',
  'bind',
  'bind_metrics',
  'serve',
]);

const prerequisitesStage = Effect.scoped(
  Effect.gen(function* () {
    const stage = yield* startStage('prerequisites');
    const started = yield* Clock.currentTimeMillis;
    const outcomes = yield* checkPrerequisites(['run', 'commit']);
    yield* stage.end;
    const time = yield* timeSince(started);
    const problems = outcomes.filter((item) => item.status === 'fail' || item.status === 'warn');
    if (problems.length === 0) return yield* Console.log(`${green('✓')} ${time}`);
    const blocking = blocksDev(outcomes);
    yield* Console.log(`${blocking ? red('✗') : yellow('⚠')} ${time}`);
    yield* Console.log(formatReport(problems, { green, red, yellow, dim, bold }));
    if (blocking) {
      return yield* new UsageError({
        message: red(
          '\nfix the items marked ✗, then run bun run dev again (bun run doctor shows every check)'
        ),
      });
    }
    yield* Console.log(
      dim('bun run dev goes on, fix these when you can (bun run doctor shows every check)')
    );
  })
);

type StageOptions = {
  readonly progress?: (line: string) => string | undefined;
  readonly watch?: (
    onLine: (line: string) => Effect.Effect<void>
  ) => Effect.Effect<void, never, ChildProcessSpawner.ChildProcessSpawner>;
};

const runStage = (
  label: string,
  argv: readonly [string, ...string[]],
  env: Env,
  options: StageOptions = {}
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const stage = yield* startStage(label);
      const started = yield* Clock.currentTimeMillis;
      const handle = yield* spawnPiped(argv, env);
      const output = yield* Ref.make<readonly string[]>([]);
      const onLine = (line: string) => {
        const detail = options.progress?.(line);
        return detail === undefined ? Effect.void : stage.detail(detail);
      };
      const watching =
        options.watch !== undefined && process.stdout.isTTY
          ? Option.some(yield* Effect.forkScoped(options.watch(onLine)))
          : Option.none();
      yield* Stream.merge(textLines(handle.stdout), textLines(handle.stderr)).pipe(
        Stream.runForEach((line) =>
          Ref.update(output, (lines) => [...lines, line]).pipe(Effect.andThen(onLine(line)))
        )
      );
      const code = Number(yield* handle.exitCode);
      if (Option.isSome(watching)) yield* Fiber.interrupt(watching.value);
      yield* stage.end;
      const time = yield* timeSince(started);
      if (code !== 0) {
        yield* Console.log(`${red('✗')} ${time}`);
        return yield* stageFailed(label, code, (yield* Ref.get(output)).join('\n').trimEnd());
      }
      yield* Console.log(`${green('✓')} ${time}`);
    })
  );

const dumpStage = (folder: string | undefined, env: Env) =>
  Effect.scoped(
    Effect.gen(function* () {
      const choice = dumpChoice(folder);
      if (choice.kind === 'invalid') return yield* new UsageError({ message: red(choice.reason) });
      if (choice.kind === 'sample') {
        yield* Console.log(
          `${bold('▶')} dump... ${green('✓')} the 100-poem sample (${SAMPLE_DUMP})`
        );
        return env;
      }
      const withDump = { ...env, DEV_DUMP: choice.folder };
      const stage = yield* startStage('dump');
      const started = yield* Clock.currentTimeMillis;
      if (!(yield* holdsDump(join(ROOT, 'data', 'db', choice.folder)))) {
        const pulled = yield* capture(['./scripts/data/pull.sh', `db/${choice.folder}`], {
          env: withDump,
        });
        if (pulled.exitCode !== 0) {
          yield* stage.end;
          yield* Console.log(`${red('✗')} ${yield* timeSince(started)}`);
          return yield* stageFailed('dump', pulled.exitCode, pulled.stderr.trim());
        }
      }
      yield* stage.end;
      yield* Console.log(
        `${green('✓')} ${choice.folder}, restored on a fresh database ${yield* timeSince(started)}`
      );
      yield* Console.log(
        dim(`  to switch an existing database, run bun run db:reset --dump ${choice.folder}`)
      );
      return withDump;
    })
  );

const preflightStage = (target: 'api' | 'mcp', env: Env) =>
  Effect.scoped(
    Effect.gen(function* () {
      const stage = yield* startStage('preflight');
      const started = yield* Clock.currentTimeMillis;
      const result = yield* capture(['bun', 'scripts/dev/preflight.ts', target], { env });
      yield* stage.end;
      const time = yield* timeSince(started);
      const output = [result.stdout, result.stderr]
        .filter((text) => text !== '')
        .join('\n')
        .trim();
      if (result.exitCode !== 0) {
        yield* Console.log(`${red('✗')} ${time}`);
        return yield* stageFailed('preflight', result.exitCode, output);
      }
      if (output !== '') {
        yield* Console.log(`${yellow('⚠')} ${time}`);
        return yield* Console.warn(yellow(output));
      }
      yield* Console.log(`${green('✓')} ${time}`);
    })
  );

const ensureWebEnvFile = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const envFile = join(ROOT, 'apps', 'web', '.env');
  if (yield* fs.exists(envFile)) return;
  yield* fs.writeFileString(envFile, `PUBLIC_API_URL=http://localhost:${DEV_API_PORT}\n`);
});

const RECLAIMABLE = /^\s*(Images|Containers|Build Cache):\s*(\S+)/gm;

const printReclaimable = (env: Env) =>
  Effect.scoped(
    Effect.gen(function* () {
      const stage = yield* startStage('docker disk usage', false);
      const result = yield* capture(
        ['bash', '-c', 'source scripts/lib/reclaimable.sh && print_reclaimable'],
        { env }
      ).pipe(Effect.orElseSucceed(() => ({ exitCode: -1, stdout: '', stderr: '' })));
      yield* stage.clear;
      const items = [...result.stdout.matchAll(RECLAIMABLE)].map(
        ([, type, size]) => `${size} ${(type ?? '').toLowerCase()}`
      );
      if (items.length === 0) return;
      yield* Console.log(
        dim(`  ${items.join(', ')} reclaimable (docker system prune to clean up)`)
      );
    })
  );

const tagDbContainer = (env: Env) =>
  Effect.scoped(
    Effect.gen(function* () {
      const stage = yield* startStage('db container tag', false);
      const ps = yield* capture(['./scripts/dev/compose.sh', 'ps', '-q', 'db'], { env });
      const containerId = ps.stdout.trim();
      if (containerId === '') return yield* stage.clear;
      const tagged = yield* capture(
        [
          'bash',
          '-c',
          'source scripts/lib/tag-db-container.sh && tag_db_container "$1"',
          '--',
          containerId,
        ],
        { env }
      );
      yield* stage.clear;
      const output = [tagged.stdout, tagged.stderr]
        .filter((text) => text !== '')
        .join('\n')
        .trim();
      if (output !== '') yield* Console.log(dim(`  ${output}`));
    })
  );

const watchDbLog = (env: Env) => (onLine: (line: string) => Effect.Effect<void>) =>
  capture(['./scripts/dev/compose.sh', 'logs', '--tail', '5', '--no-log-prefix', 'db'], {
    env,
  }).pipe(
    Effect.flatMap((result) =>
      Effect.forEach(result.stdout.split('\n'), onLine, { discard: true })
    ),
    Effect.ignore,
    Effect.delay(Duration.millis(DB_LOG_POLL_MS)),
    Effect.forever
  );

type JsonRecord = Readonly<Record<string, unknown>>;

const readString = (record: JsonRecord, key: string): string | undefined => {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
};

const readNumber = (record: JsonRecord, key: string): number | undefined => {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
};

const serviceLines =
  (name: 'api' | 'mcp', verbose: boolean): LineHandler =>
  (raw, markReady) => {
    const prefix = name === 'api' ? magenta(name) : yellow(name);
    const parsed = parseJsonObject(raw);
    if (Result.isFailure(parsed)) return say(`${prefix} │ ${raw}`);
    const record = parsed.success;
    const stage = readString(record, 'stage');
    if (stage === 'ready') {
      const port = readNumber(record, 'port');
      return port === undefined ? Effect.void : markReady(`http://localhost:${port}`);
    }
    if (stage === 'draining' || stage === 'stopped') return Effect.void;
    if (stage !== undefined && SERVICE_FAILURE_STAGES.has(stage)) {
      return say(`${red('✗')} ${name} ${stage}: ${readString(record, 'error') ?? 'unknown error'}`);
    }
    const kind = readString(record, 'kind');
    if (kind === 'completed') return verbose ? say(`${prefix} │ ${raw}`) : Effect.void;
    if (kind === 'completed_error') {
      const status = readNumber(record, 'status_code');
      const method = readString(record, 'method');
      const path = readString(record, 'path');
      const duration = readNumber(record, 'duration_milliseconds');
      return say(`${prefix} │ ${red(String(status))} ${method} ${path} (${duration}ms)`);
    }
    return say(`${prefix} │ ${raw}`);
  };

const WEB_TASK_PREFIX = /^@qafiyah\/web:dev:\s?/;
const TURBO_PREFIXES = [
  'Attention:',
  'Turborepo',
  '•',
  'Follow @turborepo',
  'codemod@latest',
  'Tasks:',
  'Cached:',
  'Time:',
  'cache bypass',
  '$ ',
];

function isTurboBoilerplate(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed === '') return true;
  if (/^─+$/.test(trimmed)) return true;
  return TURBO_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function isAstroBoilerplate(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed === '') return true;
  if (trimmed.startsWith('┃') || trimmed.startsWith('┏') || trimmed.startsWith('┗')) return true;
  if (/^astro\s+v[\d.]+ ready in/.test(trimmed)) return true;
  if (trimmed.includes('[vite] connected.')) return true;
  if (trimmed.includes('[types] Generated')) return true;
  if (trimmed.includes('Enabling sessions with filesystem storage')) return true;
  if (trimmed.includes('watching for file changes')) return true;
  const requestMatch = /^\d{2}:\d{2}:\d{2}\s+\[(\d{3})\]/.exec(trimmed);
  if (requestMatch) return Number(requestMatch[1]) < 400;
  return false;
}

const WEB_PREFIX = cyan('web');
const LOCAL_URL = /Local\s+(\S+)/;

const webLines =
  (verbose: boolean): LineHandler =>
  (raw, markReady) => {
    if (verbose) return say(`${WEB_PREFIX} │ ${raw}`);
    const local = LOCAL_URL.exec(raw);
    if (local) return markReady(local[1] ?? '');
    if (isTurboBoilerplate(raw)) return Effect.void;
    const content = raw.replace(WEB_TASK_PREFIX, '');
    if (content !== raw && (isTurboBoilerplate(content) || isAstroBoilerplate(content))) {
      return Effect.void;
    }
    return say(`${WEB_PREFIX} │ ${content}`);
  };

const DEFAULT_ENV: Env = {
  LANG: 'en_US.UTF-8',
  POSTGRES_PASSWORD: process.env['POSTGRES_PASSWORD'] ?? 'qafiyah',
  PG_API_PASSWORD: process.env['PG_API_PASSWORD'] ?? 'qafiyah-dev-pg-reader',
  PG_ACCOUNTS_PASSWORD: process.env['PG_ACCOUNTS_PASSWORD'] ?? 'qafiyah-dev-pg-accounts',
  PG_MONITOR_PASSWORD: process.env['PG_MONITOR_PASSWORD'] ?? 'qafiyah-dev-pg-monitor',
  GRAFANA_ADMIN_PASSWORD: process.env['GRAFANA_ADMIN_PASSWORD'] ?? 'qafiyah-dev-grafana',
};

const serveAll = (env: Env, verbose: boolean) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Console.log(green('✓ stopped')));
      const api = yield* startWatched(
        'api',
        ['./target/debug/qafiyah-api'],
        env,
        serviceLines('api', verbose)
      );
      yield* Effect.addFinalizer(() => Console.log(`\n${bold('▶')} stopping...`));
      yield* waitReady(api);
      const mcp = yield* startWatched(
        'mcp',
        ['./target/debug/qafiyah-mcp'],
        {
          ...env,
          INTERNAL_API_URL: `http://localhost:${DEV_API_PORT}`,
          MCP_PORT: String(DEV_MCP_PORT),
        },
        serviceLines('mcp', verbose)
      );
      yield* waitReady(mcp);
      const web = yield* startWatched(
        'web',
        ['turbo', 'run', 'dev', '--filter=@qafiyah/web'],
        env,
        webLines(verbose)
      );
      yield* waitReady(web);
      const [crashed, code] = yield* Effect.raceAll(
        [api, mcp, web].map((watched) =>
          watched.exited.pipe(Effect.map((exitCode) => [watched.name, exitCode] as const))
        )
      );
      yield* Console.log(`\n${red('✗')} ${crashed} exited unexpectedly (code ${code})`);
      return yield* new CommandFailed({
        message: `${crashed} exited unexpectedly`,
        command: crashed,
        exitCode: code === 0 ? 1 : code,
      });
    })
  );

const dev = Command.make(
  'dev',
  {
    dump: Flag.String('dump').pipe(
      Flag.withDescription('Restore this full dump folder instead of the 100-poem sample'),
      Flag.optional
    ),
    verbose: Flag.Boolean('verbose').pipe(
      Flag.withDescription('Print every line the servers write'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* ({ dump, verbose }) {
    yield* prerequisitesStage;
    const withDump = yield* dumpStage(Option.getOrUndefined(dump), DEFAULT_ENV);
    yield* runStage(
      'docker (db)',
      ['./scripts/dev/compose.sh', 'up', '-d', '--wait', 'db'],
      withDump,
      { progress: composeProgress(), watch: watchDbLog(withDump) }
    );
    yield* tagDbContainer(withDump);
    yield* runStage(
      'search-indexer',
      ['./scripts/dev/compose.sh', 'run', '--rm', '--build', '--no-deps', 'search-indexer'],
      withDump,
      { progress: (line) => indexerProgress(line) ?? imageBuildProgress(line) }
    );
    yield* ensureWebEnvFile;
    const urls = serviceUrls({ ...process.env, ...withDump });
    const env: Env = {
      ...withDump,
      DATABASE_URL: urls.corpusDatabase,
      ACCOUNTS_DATABASE_URL: urls.accountsDatabase,
      SEARCH_INDEX_DIR: join(ROOT, '.dev', 'search-index'),
      SEARCH_DICTIONARY_DIR: join(ROOT, 'crates', 'search', 'hunspell', 'ar'),
    };
    yield* printReclaimable(env);
    yield* preflightStage('api', env);
    yield* preflightStage('mcp', env);
    yield* runStage(
      'api and mcp build',
      ['cargo', 'build', '-p', 'qafiyah-api', '-p', 'qafiyah-mcp'],
      env,
      {
        progress: cargoProgress(),
      }
    );
    yield* serveAll(env, verbose);
  })
);

runScript(Command.run(dev, { version: '1' }));
