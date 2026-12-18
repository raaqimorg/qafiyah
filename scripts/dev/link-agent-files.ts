#!/usr/bin/env bun

import { dirname, relative } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';

import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { walkFiles } from '../lib/walk';

const SOURCE = 'AGENTS.md';
const LINKS = ['CLAUDE.md', 'GEMINI.md'] as const;

const ensureLink = Effect.fn('ensureLink')(function* (dir: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const linkPath = `${dir}/${name}`;
  const label = relative(ROOT, linkPath);
  const target = yield* fs.readLink(linkPath).pipe(Effect.option);
  if (target._tag === 'Some') {
    if (target.value === SOURCE) return yield* Console.log(`  ok    ${label}`);
    yield* fs.remove(linkPath);
  } else if (yield* fs.exists(linkPath)) {
    return yield* Console.log(`  skip  ${label} (exists, not a symlink)`);
  }
  yield* fs.symlink(SOURCE, linkPath).pipe(
    Effect.andThen(Console.log(`  link  ${label} -> ${SOURCE}`)),
    Effect.catch((error) =>
      Console.log(
        `  warn  ${label}: ${error.message}\n        On Windows, creating symlinks needs Developer Mode or an admin shell.`
      )
    )
  );
});

runScript(
  Effect.gen(function* () {
    const agentsFiles = yield* walkFiles(ROOT, { exts: [SOURCE] });
    yield* Effect.forEach(agentsFiles, (agentsFile) =>
      Effect.forEach(LINKS, (name) => ensureLink(dirname(agentsFile), name))
    );
  })
);
