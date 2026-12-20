#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { serviceUrls } from '../dev/service-urls';
import { capture, requireTool, run } from '../lib/command';
import { UsageError } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

const mutateScope = (all: boolean, base: string, dir: string) =>
  Effect.gen(function* () {
    if (all) return ['--jobs', '4'];
    const fs = yield* FileSystem.FileSystem;
    const diff = yield* capture(['git', 'diff', base, '--', 'apps/api/src']);
    if (diff.exitCode !== 0) {
      return yield* new UsageError({
        message: `cannot diff against ${base}: ${diff.stderr.trim()}`,
      });
    }
    if (diff.stdout.length === 0) return null;
    const file = join(dir, 'api.diff');
    yield* fs.writeFileString(file, diff.stdout);
    return ['--in-diff', file];
  });

const mutants = Command.make(
  'mutants',
  {
    all: Flag.Boolean('all').pipe(
      Flag.withDescription('Mutate every line, not only the change'),
      Flag.withDefault(false)
    ),
    base: Flag.String('base').pipe(
      Flag.withDescription('The git ref whose diff picks the lines to mutate'),
      Flag.withDefault('origin/main')
    ),
    passthrough: Argument.String('cargo-mutants-args').pipe(
      Argument.withDescription('Arguments for cargo-mutants, after --'),
      Argument.variadic()
    ),
  },
  Effect.fn(function* ({ all, base, passthrough }) {
    yield* requireTool('cargo-mutants', 'cargo install cargo-mutants --locked');
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'qafiyah-mutants-' });
    const scope = yield* mutateScope(all, base, dir);
    if (scope === null) {
      return yield* Console.log(
        `no change in apps/api/src since ${base}, nothing to mutate (--all mutates everything)`
      );
    }
    yield* run(['./scripts/dev/compose.sh', 'up', '-d', '--wait', 'db']);
    yield* run([
      './scripts/dev/compose.sh',
      'run',
      '--rm',
      '--build',
      '--no-deps',
      'search-indexer',
    ]);
    yield* fs.makeDirectory(join(ROOT, 'reports'), { recursive: true });
    const urls = serviceUrls(process.env);
    yield* run(
      [
        'cargo',
        'mutants',
        '--package',
        'qafiyah-api',
        '--output',
        'reports/mutants',
        '--no-shuffle',
        ...scope,
        ...passthrough,
      ],
      {
        env: {
          QAFIYAH_TEST_DATABASE_URL: urls.corpusDatabase,
          QAFIYAH_TEST_ACCOUNTS_DATABASE_URL: urls.accountsDatabase,
          QAFIYAH_TEST_SEARCH_INDEX_DIR: `${ROOT}/.dev/search-index`,
        },
      }
    );
  }, Effect.scoped)
);

runScript(Command.run(mutants, { version: '1' }));
