import type { WordCount } from './word-bases';

const COUNT = /^\d+$/;

export function parseWordCounts(tsv: string): WordCount[] {
  return tsv
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [word, useCount, finalUseCount, ...rest] = line.split('\t');
      if (
        word === undefined ||
        useCount === undefined ||
        finalUseCount === undefined ||
        rest.length > 0
      )
        throw new TypeError(`a word row needs three columns: ${line}`);
      if (!COUNT.test(useCount) || !COUNT.test(finalUseCount))
        throw new TypeError(`a word row needs whole counts: ${line}`);
      return { word, useCount: Number(useCount), finalUseCount: Number(finalUseCount) };
    });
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
