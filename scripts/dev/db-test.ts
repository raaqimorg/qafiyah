#!/usr/bin/env bun

import { serviceUrls } from './service-urls';

const ROOT = `${import.meta.dir}/../..`;

function run(cmd: string[], extra: Record<string, string> = {}): Promise<number> {
  const proc = Bun.spawn(cmd, {
    cwd: ROOT,
    env: { ...process.env, ...extra },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  return proc.exited;
}

const stack = ['./scripts/dev/compose.sh', 'up', '-d', '--wait', 'db'];
if ((await run(stack)) !== 0) process.exit(1);
const indexer = ['./scripts/dev/compose.sh', 'run', '--rm', '--no-deps', 'search-indexer'];
if ((await run(indexer)) !== 0) process.exit(1);

const urls = serviceUrls(process.env);

const api = await run(['cargo', 'test', '-p', 'qafiyah-api', '--locked', '--test', 'db'], {
  QAFIYAH_TEST_DATABASE_URL: urls.corpusDatabase,
  QAFIYAH_TEST_DATABASE_ADMIN_URL: urls.corpusOwner,
  QAFIYAH_TEST_ACCOUNTS_DATABASE_URL: urls.accountsDatabase,
  QAFIYAH_TEST_SEARCH_INDEX_DIR: `${ROOT}/.dev/search-index`,
});
if (api !== 0) process.exit(api);

process.exit(
  await run(['cargo', 'test', '-p', 'qafiyah-search-indexer', '--locked'], {
    QAFIYAH_TEST_DATABASE_URL: urls.corpusDatabase,
  })
);
