#!/usr/bin/env bun

import { join, relative } from 'node:path';

import { Effect, FileSystem } from 'effect';

import { reportViolations } from '../lib/report';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { listUnignoredFiles } from '../lib/tracked-files';
import { IGNORED_DIRS as BUILD_DIRS, toPosixPath } from '../lib/walk';

import type { PlatformError } from 'effect/PlatformError';

const IGNORED_DIRS = new Set([
  ...BUILD_DIRS,
  '.claude',
  '.github',
  '.vscode',
  'data',
  'docs',
  'graft',
  'tmp',
]);

const IGNORED_REL_PATHS = new Set(['apps/web/public', 'apps/api/migrations']);

const IGNORED_FILES = new Set(['.DS_Store']);

const VALIDATED_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.astro',
  '.json',
  '.toml',
  '.yml',
  '.yaml',
  '.css',
  '.sh',
  '.conf',
  '.sql',
]);

const ALLOWED_BASENAMES = new Set(['Cargo.toml']);

const SEGMENT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BRACKET_RE = /^\[\.{0,3}[a-z0-9]+(?:-[a-z0-9]+)*\]$/;

const isValidSegment = (segment: string): boolean =>
  SEGMENT_RE.test(segment) || BRACKET_RE.test(segment);

function shouldValidateFile(name: string): boolean {
  if (IGNORED_FILES.has(name)) return false;
  if (ALLOWED_BASENAMES.has(name)) return true;
  if (name.startsWith('.')) return true;
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return VALIDATED_EXTS.has(name.slice(dot));
}

function isValidFile(name: string): boolean {
  if (ALLOWED_BASENAMES.has(name)) return true;
  const stripped = name.startsWith('.') ? name.slice(1) : name;
  const bracketed = /^(\[[^\]]*\])(.*)$/u.exec(stripped);
  if (bracketed) {
    const [, head = '', rest = ''] = bracketed;
    if (!BRACKET_RE.test(head)) return false;
    return (
      rest === '' ||
      rest
        .slice(1)
        .split('.')
        .every((segment) => isValidSegment(segment))
    );
  }
  return stripped.split('.').every((segment) => isValidSegment(segment));
}

function isValidDir(name: string): boolean {
  const stripped = name.startsWith('.') ? name.slice(1) : name;
  return stripped.split('.').every((segment) => isValidSegment(segment));
}

const visibleSet = (paths: readonly string[]): ReadonlySet<string> =>
  new Set(
    paths.flatMap((path) => {
      const parts = path.split('/');
      return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
    })
  );

type Violation = { readonly kind: 'file' | 'dir'; readonly path: string };

const walk = (
  dir: string,
  visible: ReadonlySet<string>
): Effect.Effect<readonly Violation[], PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const entries = (yield* fs.readDirectory(dir)).toSorted();
    const nested = yield* Effect.forEach(entries, (entry) =>
      Effect.gen(function* () {
        const full = join(dir, entry);
        const rel = toPosixPath(relative(ROOT, full));
        if (!visible.has(rel)) return [];
        const info = yield* fs.stat(full);
        if (info.type === 'Directory') {
          if (IGNORED_DIRS.has(entry) || IGNORED_REL_PATHS.has(rel)) return [];
          const isRustModuleDir = yield* fs.exists(join(full, 'mod.rs'));
          const own: readonly Violation[] =
            !isValidDir(entry) && !isRustModuleDir ? [{ kind: 'dir', path: rel }] : [];
          return [...own, ...(yield* walk(full, visible))];
        }
        if (!shouldValidateFile(entry) || isValidFile(entry)) return [];
        return [{ kind: 'file', path: rel } satisfies Violation];
      })
    );
    return nested.flat();
  });

runScript(
  Effect.gen(function* () {
    const visible = visibleSet(yield* listUnignoredFiles);
    const violations = yield* walk(ROOT, visible);
    yield* reportViolations({
      title: 'Naming convention violations:',
      lines: violations.map((v) => `${v.kind.padEnd(4)} ${v.path}`),
      rule: [
        'Rule: every dot-separated segment of a name must be kebab-case',
        '      ([a-z0-9]+ joined by single hyphens).',
        'Allow-listed:',
        '  - Astro brackets, e.g. [slug], [page], [...rest]',
        '  - Numeric segments, e.g. 404.astro',
        `  - Docs/special files: ${[...ALLOWED_BASENAMES].join(', ')}`,
      ],
      ok: 'All file and directory names conform.',
    });
  })
);
