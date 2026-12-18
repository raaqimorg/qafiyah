#!/usr/bin/env bun

import { Effect, FileSystem } from 'effect';
import { hasSqlDetails, parse, parsePlPgSQL } from 'libpg-query';

import { reportViolations } from '../lib/report';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { listTrackedFiles } from '../lib/tracked-files';

const PSQL_VARIABLE = /(?<![:\w]):(?:'[A-Za-z_]\w*'|"[A-Za-z_]\w*"|[A-Za-z_]\w*)/g;

const PSQL_PLACEHOLDERS = { "'": "'psql'", '"': '"psql"' } as const;

function substitutePsqlVariables(sql: string): string {
  return sql.replaceAll(PSQL_VARIABLE, (variable) => {
    const quote = variable.charAt(1);
    return quote === "'" || quote === '"' ? PSQL_PLACEHOLDERS[quote] : 'NULL';
  });
}

function describe(error: unknown, sql: string): string {
  if (hasSqlDetails(error)) {
    const position = error.sqlDetails?.cursorPosition;
    if (position !== undefined) {
      const line = sql.slice(0, position).split('\n').length;
      return `line ${line}: ${error.message}`;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

const syntaxError = Effect.fn('syntaxError')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem;
  const sql = substitutePsqlVariables(yield* fs.readFileString(`${ROOT}/${path}`));
  const parseWith = (parser: (text: string) => Promise<unknown>) =>
    Effect.tryPromise({
      try: () => parser(sql),
      catch: (error) => `${path}: ${describe(error, sql)}`,
    });
  return yield* parseWith(parse).pipe(
    Effect.andThen(parseWith(parsePlPgSQL)),
    Effect.as(undefined),
    Effect.catch((message) => Effect.succeed(message))
  );
});

runScript(
  Effect.gen(function* () {
    const files = (yield* listTrackedFiles).filter((path) => path.endsWith('.sql'));
    const errors = yield* Effect.forEach(files, syntaxError, { concurrency: 'unbounded' });
    yield* reportViolations({
      title: 'SQL the PostgreSQL 18 parser rejects:',
      lines: errors.filter((error): error is string => error !== undefined),
      rule: ['Each .sql file must parse, PL/pgSQL function and DO bodies included.'],
      ok: `PostgreSQL 18 parser accepts all ${files.length} SQL files, PL/pgSQL bodies included.`,
    });
  })
);
