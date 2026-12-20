#!/usr/bin/env bun

import { Effect } from 'effect';

import { run } from '../lib/command';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { serviceUrls } from './service-urls';

runScript(
  Effect.gen(function* () {
    yield* run(['./scripts/dev/compose.sh', 'up', '-d', '--wait', 'db']);
    yield* run([
      './scripts/dev/compose.sh',
      'run',
      '--rm',
      '--build',
      '--no-deps',
      'search-indexer',
    ]);
    const urls = serviceUrls(process.env);
    yield* run(['cargo', 'test', '-p', 'qafiyah-api', '--locked', '--test', 'db'], {
      env: {
        QAFIYAH_TEST_DATABASE_URL: urls.corpusDatabase,
        QAFIYAH_TEST_DATABASE_ADMIN_URL: urls.corpusOwner,
        QAFIYAH_TEST_ACCOUNTS_DATABASE_URL: urls.accountsDatabase,
        QAFIYAH_TEST_SEARCH_INDEX_DIR: `${ROOT}/.dev/search-index`,
      },
    });
    yield* run(['cargo', 'test', '-p', 'qafiyah-search-indexer', '--locked'], {
      env: { QAFIYAH_TEST_DATABASE_URL: urls.corpusDatabase },
    });
  })
);
