#!/usr/bin/env bun

import { Console, Effect, Result } from 'effect';
import { Argument, Command } from 'effect/cli';

import { queryDevDb } from '../lib/dev-db';
import { CheckFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

import { publishSql } from './translation-sql';

const publish = Command.make(
  'publish',
  {
    locale: Argument.String('locale').pipe(
      Argument.withDescription('The locale to publish, such as en')
    ),
  },
  Effect.fn(function* ({ locale }) {
    const sql = publishSql(locale);
    if (Result.isFailure(sql)) return yield* new CheckFailed({ message: sql.failure });
    yield* queryDevDb(sql.success);
    yield* Console.log(`${locale} covers every row and is published in the dev database`);
  })
);

const translations = Command.make('translations').pipe(Command.withSubcommands([publish]));

runScript(Command.run(translations, { version: '1' }));
