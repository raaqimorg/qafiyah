import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from '../lib/root';

import { dictionaryStems, mergeWords } from './word-bases';
import { parseWordCounts, wordsLoadSql } from './word-load';

const MIN_WORD_USE_COUNT = 3;
const DICTIONARY = 'crates/search/hunspell/ar/ar.dic';
const DIR = 'reports/corpus/words';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function query(sql: string): string {
  const result = Bun.spawnSync(
    [
      './scripts/dev/compose.sh',
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      'qafiyah',
      '-d',
      'qafiyah',
      '-v',
      'ON_ERROR_STOP=1',
      '-At',
      '-F',
      '\t',
      '-c',
      sql,
    ],
    { cwd: ROOT, stderr: 'inherit' }
  );
  if (!result.success) fail('psql failed');
  return result.stdout.toString();
}

const counts = parseWordCounts(
  query('SELECT word, use_count, final_use_count FROM public.count_verse_words()')
);
const stems = dictionaryStems(await Bun.file(join(ROOT, DICTIONARY)).text());
const words = mergeWords(counts, stems, MIN_WORD_USE_COUNT);
const bases = mergeWords(counts, stems, 1).length;

mkdirSync(join(ROOT, DIR), { recursive: true });
const out = join(DIR, 'words.sql');
await Bun.write(join(ROOT, out), wordsLoadSql(words));
console.log(`${counts.length} surface words, ${bases} base words, ${words.length} kept words`);
console.log(`wrote ${out}`);
