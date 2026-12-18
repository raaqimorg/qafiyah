import { join, sep } from 'node:path';

import { Effect, FileSystem } from 'effect';

import type { PlatformError } from 'effect/PlatformError';

const SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.astro'] as const;

export const IGNORED_DIRS: ReadonlySet<string> = new Set([
  '.astro',
  '.git',
  '.husky',
  '.next',
  '.turbo',
  '.wrangler',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'target',
]);

export function toPosixPath(path: string, separator = sep): string {
  return path.split(separator).join('/');
}

type WalkOptions = {
  readonly exts?: readonly string[];
  readonly ignoredDirs?: ReadonlySet<string>;
};

export const walkFiles = (
  dir: string,
  options: WalkOptions = {}
): Effect.Effect<readonly string[], PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(dir))) return [];
    const exts = options.exts ?? SOURCE_EXTS;
    const ignored = options.ignoredDirs ?? IGNORED_DIRS;
    const entries = (yield* fs.readDirectory(dir))
      .toSorted()
      .filter((entry) => !ignored.has(entry));
    const nested = yield* Effect.forEach(entries, (entry) =>
      Effect.gen(function* () {
        const full = join(dir, entry);
        const info = yield* fs.stat(full);
        if (info.type === 'Directory') return yield* walkFiles(full, options);
        return exts.some((ext) => entry.endsWith(ext)) ? [toPosixPath(full)] : [];
      })
    );
    return nested.flat();
  });
