import { expect, test } from 'bun:test';

import { Result } from 'effect';

import { parseWordCounts, wordsLoadSql } from './word-load';

const failureOf = (result: Result.Result<unknown, string>): string =>
  Result.isFailure(result) ? result.failure : '';

test('parses psql rows', () =>
  expect(Result.getOrThrow(parseWordCounts('سلام\t4\t3\nنادر\t2\t0\n'))).toEqual([
    { word: 'سلام', useCount: 4, finalUseCount: 3 },
    { word: 'نادر', useCount: 2, finalUseCount: 0 },
  ]));

test('rejects a row with a missing column', () =>
  expect(failureOf(parseWordCounts('سلام\t4\n'))).not.toBe(''));

test('rejects a count that is not a whole number', () =>
  expect(failureOf(parseWordCounts('سلام\t4.5\t3\n'))).not.toBe(''));

test('writes one transaction that replaces the words and refreshes the endings', () =>
  expect(wordsLoadSql([{ word: 'سلام', useCount: 4, finalUseCount: 3 }])).toBe(
    [
      'BEGIN;',
      'DELETE FROM public.words;',
      'COPY public.words (word, use_count, final_use_count) FROM STDIN;',
      'سلام\t4\t3',
      '\\.',
      'SELECT public.refresh_word_endings();',
      'COMMIT;',
      '',
    ].join('\n')
  ));
