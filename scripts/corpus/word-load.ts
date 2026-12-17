import { Result } from 'effect';

import type { WordCount } from './word-bases';

const COUNT = /^\d+$/;

function parseWordCount(line: string): Result.Result<WordCount, string> {
  const [word, useCount, finalUseCount, ...rest] = line.split('\t');
  if (
    word === undefined ||
    useCount === undefined ||
    finalUseCount === undefined ||
    rest.length > 0
  )
    return Result.fail(`a word row needs three columns: ${line}`);
  if (!COUNT.test(useCount) || !COUNT.test(finalUseCount))
    return Result.fail(`a word row needs whole counts: ${line}`);
  return Result.succeed({ word, useCount: Number(useCount), finalUseCount: Number(finalUseCount) });
}

export function parseWordCounts(tsv: string): Result.Result<WordCount[], string> {
  return Result.all(
    tsv
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => parseWordCount(line))
  );
}

export function wordsLoadSql(words: readonly WordCount[]): string {
  return [
    'BEGIN;',
    'DELETE FROM public.words;',
    'COPY public.words (word, use_count, final_use_count) FROM STDIN;',
    ...words.map((word) => `${word.word}\t${word.useCount}\t${word.finalUseCount}`),
    '\\.',
    'SELECT public.refresh_word_endings();',
    'COMMIT;',
    '',
  ].join('\n');
}
