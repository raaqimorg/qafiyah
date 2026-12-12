import type { WordCount } from './word-bases';

const COUNT = /^\d+$/;

export function parseWordCounts(tsv: string): WordCount[] {
  return tsv
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [word, uses, finalUses, ...rest] = line.split('\t');
      if (word === undefined || uses === undefined || finalUses === undefined || rest.length > 0)
        throw new TypeError(`a word row needs three columns: ${line}`);
      if (!COUNT.test(uses) || !COUNT.test(finalUses))
        throw new TypeError(`a word row needs whole counts: ${line}`);
      return { word, uses: Number(uses), finalUses: Number(finalUses) };
    });
}

export function wordsLoadSql(words: readonly WordCount[]): string {
  return [
    'BEGIN;',
    'DELETE FROM public.words;',
    'COPY public.words (word, uses, final_uses) FROM STDIN;',
    ...words.map((word) => `${word.word}\t${word.uses}\t${word.finalUses}`),
    '\\.',
    'SELECT public.refresh_word_endings();',
    'COMMIT;',
    '',
  ].join('\n');
}
