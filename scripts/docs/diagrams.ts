#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Command } from 'effect/cli';

import { checkFlag } from '../lib/cli';
import { output } from '../lib/command';
import { CheckFailed } from '../lib/errors';
import { writeOrCheckGeneratedFile } from '../lib/generated-file';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { generatedName, stale, withHeader } from './diagram-files';

const STRUCTURIZR_IMAGE = 'structurizr/structurizr:2026.09.19';
const PLANTUML_IMAGE = 'plantuml/plantuml:1.2026.8';
const SOURCE_DIR = join(ROOT, 'docs/architecture');
const LEGEND = 'legend.puml';
const OUT_DIR = 'docs/architecture/generated/structurizr';
const REMEDY = ['Run: bun run docs:diagrams, then review the diff.'];
const CALLER = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;

const listed = (dir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return (yield* fs.exists(dir)) ? yield* fs.readDirectory(dir) : [];
  });

const render = Effect.fn('render')(function* (work: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* output([
    'docker',
    'run',
    '--rm',
    '--user',
    CALLER,
    '-v',
    `${SOURCE_DIR}:/source:ro`,
    '-v',
    `${work}:/work`,
    STRUCTURIZR_IMAGE,
    'export',
    '-w',
    '/source/workspace.dsl',
    '-f',
    'plantuml/c4plantuml',
    '-o',
    '/work',
  ]);
  yield* fs.copyFile(join(SOURCE_DIR, LEGEND), join(work, LEGEND));
  yield* output([
    'docker',
    'run',
    '--rm',
    '--user',
    CALLER,
    '-v',
    `${work}:/work`,
    PLANTUML_IMAGE,
    '-tsvg',
    '-failfast2',
    '-o',
    '/work',
    '/work/structurizr-*.puml',
  ]);
  const files = (yield* listed(work)).toSorted((a, b) => a.localeCompare(b));
  const named = files.flatMap((file) => {
    const name = generatedName(file);
    return name === undefined ? [] : [{ file, name }];
  });
  const rendered = yield* Effect.forEach(named, ({ file, name }) =>
    fs.readFileString(join(work, file)).pipe(Effect.map((svg) => [name, withHeader(svg)] as const))
  );
  if (rendered.length === 0) {
    return yield* new CheckFailed({ message: 'The export produced no diagrams.' });
  }
  return new Map(rendered);
});

const settle = Effect.fn('settle')(function* (
  rendered: ReadonlyMap<string, string>,
  check: boolean
) {
  const fs = yield* FileSystem.FileSystem;
  const outcomes = yield* Effect.forEach([...rendered], ([name, svg]) =>
    writeOrCheckGeneratedFile({
      out: join(OUT_DIR, name),
      rendered: svg,
      summary: `the ${name.replace('.gen.svg', '')} view of docs/architecture/workspace.dsl`,
      remedy: REMEDY,
      check,
    }).pipe(
      Effect.as(0),
      Effect.catchTag('CheckFailed', (error) => Console.error(error.message).pipe(Effect.as(1)))
    )
  );
  const staleNames = stale(yield* listed(OUT_DIR), [...rendered.keys()]);
  const removals = yield* Effect.forEach(staleNames, (name) => {
    const path = join(OUT_DIR, name);
    return check
      ? Console.error(
          [`${path} is no longer a view of the model.`, '', ...REMEDY, ''].join('\n')
        ).pipe(Effect.as(1))
      : fs.remove(path).pipe(Effect.andThen(Console.log(`removed ${path}`)), Effect.as(0));
  });
  const failed = [...outcomes, ...removals].reduce((sum, count) => sum + count, 0);
  if (failed > 0) {
    return yield* new CheckFailed({ message: `${failed} diagram files are out of date.` });
  }
});

const diagrams = Command.make(
  'docs-diagrams',
  { check: checkFlag },
  Effect.fn(function* ({ check }) {
    const fs = yield* FileSystem.FileSystem;
    const work = yield* fs.makeTempDirectoryScoped({ prefix: 'qafiyah-diagrams-' });
    yield* settle(yield* render(work), check);
  }, Effect.scoped)
);

runScript(Command.run(diagrams, { version: '1' }));
