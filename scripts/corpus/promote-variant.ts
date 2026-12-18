#!/usr/bin/env bun

import { Console, Effect, Result, Schema } from 'effect';
import { FileSystem } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { readJson } from '../lib/json';
import { runScript } from '../lib/run-script';

import { MUALLAQAT_PRIMARIES, promotionSql, type Variant } from './variant-promotion';

const VARIANT_SOURCE = 'رواية الأنباري، بضبط فيصل المنصور';

const Transcription = Schema.Record(
  Schema.String,
  Schema.Array(Schema.Struct({ n: Schema.Number, sadr: Schema.String, ajuz: Schema.String }))
);

const promoteVariant = Command.make(
  'promote-variant',
  {
    input: Argument.String('transcription.json').pipe(
      Argument.withDescription('The transcribed verses of each poem')
    ),
    output: Argument.String('out.sql').pipe(Argument.withDescription('Where to write the SQL')),
  },
  Effect.fn(function* ({ input, output }) {
    const fs = yield* FileSystem.FileSystem;
    const poems = yield* readJson(Transcription, input);
    const keys = Object.keys(poems);
    const known = Object.keys(MUALLAQAT_PRIMARIES);
    if (keys.length !== known.length || !known.every((key) => keys.includes(key))) {
      return yield* new CheckFailed({
        message: `expected exactly these poems: ${known.join(', ')}; found: ${keys.join(', ')}`,
      });
    }
    const variants: Variant[] = Object.entries(MUALLAQAT_PRIMARIES).map(([key, primarySlug]) => ({
      primarySlug,
      verses: (poems[key] ?? []).map(({ n, sadr, ajuz }) => ({ n, sadr, ajuz })),
    }));
    const sql = promotionSql(variants, VARIANT_SOURCE);
    if (Result.isFailure(sql)) return yield* new CheckFailed({ message: sql.failure });
    yield* fs.writeFileString(output, sql.success);
    const verseCount = variants.reduce((sum, variant) => sum + variant.verses.length, 0);
    yield* Console.log(`${variants.length} variants, ${verseCount} verses, written to ${output}`);
  })
);

runScript(Command.run(promoteVariant, { version: '1' }));
