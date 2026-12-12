import { existsSync } from 'node:fs';

import { err, ok, type Result } from 'neverthrow';

import { ROOT } from './root';

function listFiles(options: readonly string[]): Result<readonly string[], string> {
  const listed = Bun.spawnSync(['git', 'ls-files', '-z', ...options], { cwd: ROOT });
  if (listed.exitCode !== 0) {
    return err(`git ls-files failed: ${listed.stderr.toString().trim()}`);
  }
  return ok(
    listed.stdout
      .toString()
      .split('\0')
      .filter((path) => path !== '' && existsSync(`${ROOT}/${path}`))
  );
}

export const listTrackedFiles = (): Result<readonly string[], string> => listFiles([]);

export const listUnignoredFiles = (): Result<readonly string[], string> =>
  listFiles(['--cached', '--others', '--exclude-standard']);
