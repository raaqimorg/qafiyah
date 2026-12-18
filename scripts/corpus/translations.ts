#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { dirname, join, resolve } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import {
  fileColumnNames,
  loadSql,
  sqliteSchema,
  TRANSLATION_TABLES,
  type Row,
} from './translation-load';
import { SqliteFailed } from './translation-store';

const DEFAULT_FILE = 'data/translations/translations.sqlite';
const DEFAULT_DIR = 'reports/translations';

const messageOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

const withDatabase = <A>(
  file: string,
  options: { readonly create?: boolean; readonly readonly?: boolean },
  work: (db: Database) => A
) =>
  Effect.acquireUseRelease(
    Effect.try({
      try: () => new Database(file, options),
      catch: (cause) => new SqliteFailed({ message: messageOf(cause) }),
    }),
    (db) =>
      Effect.try({
        try: () => work(db),
        catch: (cause) => new SqliteFailed({ message: messageOf(cause) }),
      }),
    (db) => Effect.sync(() => db.close())
  );

const fileArgument = Argument.String('file.sqlite').pipe(
  Argument.withDescription(`The translations file (default: ${DEFAULT_FILE})`),
  Argument.withDefault(DEFAULT_FILE)
);

const init = Command.make(
  'init',
  { first: fileArgument },
  Effect.fn(function* ({ first }) {
    const fs = yield* FileSystem.FileSystem;
    const file = resolve(ROOT, first);
    yield* fs.makeDirectory(dirname(file), { recursive: true });
    yield* withDatabase(file, { create: true }, (db) => db.run(sqliteSchema()));
    yield* Console.log(`${file} has every translation table`);
  })
);

const sql = Command.make(
  'sql',
  {
    first: fileArgument,
    second: Argument.String('dir').pipe(
      Argument.withDescription(`Where to write translations.sql (default: ${DEFAULT_DIR})`),
      Argument.withDefault(DEFAULT_DIR)
    ),
  },
  Effect.fn(function* ({ first, second }) {
    const fs = yield* FileSystem.FileSystem;
    const file = resolve(ROOT, first);
    const dir = resolve(ROOT, second);
    if (!(yield* fs.exists(file))) {
      return yield* new CheckFailed({ message: `${file} does not exist; run init first` });
    }
    const rows = yield* withDatabase(file, { readonly: true }, (db) => {
      const found = new Map<string, Row[]>();
      for (const table of TRANSLATION_TABLES) {
        const names = fileColumnNames(table);
        found.set(
          table.name,
          db
            .query<Row, []>(
              `SELECT ${names.join(', ')} FROM ${table.name} ORDER BY ${table.key.join(', ')}`
            )
            .all()
        );
      }
      return found;
    });
    yield* fs.makeDirectory(dir, { recursive: true });
    const out = join(dir, 'translations.sql');
    yield* fs.writeFileString(out, loadSql(rows));
    for (const [name, list] of rows) {
      if (list.length > 0) yield* Console.log(`${name}: ${list.length}`);
    }
    yield* Console.log(`wrote ${out}`);
  })
);

const translations = Command.make('translations').pipe(Command.withSubcommands([init, sql]));

runScript(Command.run(translations, { version: '1' }));
