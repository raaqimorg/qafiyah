import { Effect } from 'effect';

import { output } from './command';
import { decodeJson } from './json';

import type { Schema } from 'effect';

const PSQL = 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -At -F "$0" -f -';

export const queryDevDb = (sql: string, fieldSeparator = '\t') =>
  output(['./scripts/dev/compose.sh', 'exec', '-T', 'db', 'sh', '-c', PSQL, fieldSeparator], {
    stdin: sql,
  });

export const queryDevDbJson = <S extends Schema.Top>(schema: S, sql: string) =>
  queryDevDb(sql).pipe(Effect.flatMap((text) => decodeJson(schema, text.trim())));
