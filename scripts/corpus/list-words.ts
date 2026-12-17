#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem, Result } from 'effect';

import { queryDevDb } from '../lib/dev-db';
import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { dictionaryStems, mergeWords } from './word-bases';
import { parseWordCounts, wordsLoadSql } from './word-load';

const MIN_WORD_USE_COUNT = 3;
const DICTIONARY = 'crates/search/hunspell/ar/ar.dic';
const DIR = 'reports/corpus/words';

runScript(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const tsv = yield* queryDevDb(
      'SELECT word, use_count, final_use_count FROM public.count_verse_words()'
    );
    const counts = parseWordCounts(tsv);
    if (Result.isFailure(counts)) return yield* new CheckFailed({ message: counts.failure });
    const stems = dictionaryStems(yield* fs.readFileString(join(ROOT, DICTIONARY)));
    const words = mergeWords(counts.success, stems, MIN_WORD_USE_COUNT);
    const bases = mergeWords(counts.success, stems, 1).length;
    yield* fs.makeDirectory(join(ROOT, DIR), { recursive: true });
    const out = join(DIR, 'words.sql');
    yield* fs.writeFileString(join(ROOT, out), wordsLoadSql(words));
    yield* Console.log(
      `${counts.success.length} surface words, ${bases} base words, ${words.length} kept words`
    );
    yield* Console.log(`wrote ${out}`);
  })
);
