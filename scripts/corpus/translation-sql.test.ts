import { describe, expect, test } from 'bun:test';

import { Result } from 'effect';

import { publishSql, TRANSLATION_TABLES, writeSql } from './translation-sql';

const write = (writes: Parameters<typeof writeSql>[0]) => Result.getOrThrow(writeSql(writes));

describe('writeSql', () => {
  test('writes in one transaction and checks slugs before it writes', () => {
    const sql = write([
      {
        table: 'poet_translations',
        rows: [{ poet_slug: 'x', locale: 'en', name: 'X' }],
        columns: ['name'],
        mode: 'upsert',
      },
    ]);
    expect(sql.startsWith('BEGIN;\n')).toBe(true);
    expect(sql.endsWith('COMMIT;\n')).toBe(true);
    const check = sql.indexOf(
      "RAISE EXCEPTION 'poet_translations: no poets row has the slug %', missing;"
    );
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(sql.indexOf('INSERT INTO public.poet_translations'));
  });

  test('quotes values for CSV and leaves a missing value as NULL', () => {
    const sql = write([
      {
        table: 'poet_translations',
        rows: [{ poet_slug: 'x', locale: 'en', name: 'Say "hi", friend', biography: 'a\nb' }],
        columns: ['name', 'biography'],
        mode: 'upsert',
      },
    ]);
    expect(sql).toContain('"x","en","Say ""hi"", friend",,"a\nb"\n\\.');
  });

  test.each(['a\n\\.\nCOMMIT; DROP TABLE poems; --', '\\.', 'a\r\n\\.\r\nb'])(
    'refuses a value with a line that ends the COPY data: %j',
    (biography) => {
      const written = writeSql([
        {
          table: 'poet_translations',
          rows: [{ poet_slug: 'x', locale: 'en', name: 'X', biography }],
          columns: ['name', 'biography'],
          mode: 'upsert',
        },
      ]);
      expect(Result.isFailure(written) ? written.failure : undefined).toBe(
        'poet_translations.biography of x has a line that is only \\., which ends the COPY data'
      );
    }
  );

  test('keeps a value that has \\. inside a longer line', () => {
    const sql = write([
      {
        table: 'poet_translations',
        rows: [{ poet_slug: 'x', locale: 'en', name: 'a \\. b' }],
        columns: ['name'],
        mode: 'upsert',
      },
    ]);
    expect(sql).toContain('"x","en","a \\. b",,\n\\.');
  });

  test('upserts only the written columns and keeps the rest', () => {
    const sql = write([
      {
        table: 'poet_translations',
        rows: [{ poet_slug: 'x', locale: 'en', name: 'X', nickname: null }],
        columns: ['name', 'nickname'],
        mode: 'upsert',
      },
    ]);
    expect(sql).toContain(
      'INSERT INTO public.poet_translations (poet_id, locale, name, nickname) SELECT t.id, s.locale, s.name, s.nickname FROM stage_poet_translations s JOIN public.poets t ON t.slug = s.poet_slug ON CONFLICT (poet_id, locale) DO UPDATE SET name = EXCLUDED.name, nickname = EXCLUDED.nickname;'
    );
  });

  test('updates a column of rows that already exist', () => {
    const sql = write([
      {
        table: 'poet_translations',
        rows: [{ poet_slug: 'x', locale: 'en', biography: 'B' }],
        columns: ['biography'],
        mode: 'update',
      },
    ]);
    expect(sql).toContain(
      'UPDATE public.poet_translations x SET biography = s.biography FROM stage_poet_translations s JOIN public.poets t ON t.slug = s.poet_slug WHERE x.poet_id = t.id AND x.locale = s.locale;'
    );
    expect(sql).not.toContain('INSERT INTO');
  });

  test('replaces every verse of a written poem', () => {
    const sql = write([
      {
        table: 'poem_translations',
        rows: [{ poem_slug: 'x', locale: 'en', title: 'T' }],
        columns: ['title'],
        mode: 'upsert',
      },
      {
        table: 'poem_translation_verses',
        rows: [{ poem_slug: 'x', locale: 'en', position: 1, content: 'a*b' }],
        columns: ['content'],
        mode: 'replace',
      },
    ]);
    const poem = sql.indexOf('INSERT INTO public.poem_translations ');
    const remove = sql.indexOf('DELETE FROM public.poem_translation_verses');
    const insert = sql.indexOf('INSERT INTO public.poem_translation_verses ');
    expect(poem).toBeGreaterThan(-1);
    expect(poem).toBeLessThan(remove);
    expect(remove).toBeLessThan(insert);
    expect(sql).toContain('ON CONFLICT (poem_id, locale, position) DO UPDATE SET content');
  });

  test('writes a table that has no slug by its own key', () => {
    const sql = write([
      {
        table: 'word_meanings',
        rows: [{ word: 'بها', locale: 'en', meaning: 'with it' }],
        columns: ['meaning'],
        mode: 'upsert',
      },
    ]);
    expect(sql).toContain(
      'INSERT INTO public.word_meanings (word, locale, meaning) SELECT word, locale, meaning FROM stage_word_meanings ON CONFLICT (word, locale) DO UPDATE SET meaning = EXCLUDED.meaning;'
    );
  });

  test('refuses a table that is not a translation table', () => {
    expect(
      Result.isFailure(writeSql([{ table: 'poems', rows: [], columns: ['title'], mode: 'upsert' }]))
    ).toBe(true);
  });

  test('refuses a column the table does not have', () => {
    expect(
      Result.isFailure(
        writeSql([{ table: 'poet_translations', rows: [], columns: ['title'], mode: 'upsert' }])
      )
    ).toBe(true);
  });

  test('replaces only verses', () => {
    expect(
      Result.isFailure(
        writeSql([{ table: 'poet_translations', rows: [], columns: ['name'], mode: 'replace' }])
      )
    ).toBe(true);
  });
});

describe('publishSql', () => {
  test('reads every translation table of the locale from the live tables', () => {
    const sql = Result.getOrThrow(publishSql('en'));
    for (const table of TRANSLATION_TABLES) {
      expect(sql).toContain(`CREATE TEMP VIEW stage_${table.name} AS `);
    }
    expect(sql).toContain("WHERE x.locale = 'en';");
  });

  test.each([
    ['poem', 'stage_poem_translations'],
    ['verses of the poem', 'stage_poem_translation_verses'],
    ['poet', 'stage_poet_translations'],
    ['biography of the poet', 'stage_poet_translations'],
    ['era', 'stage_era_translations'],
    ['meter', 'stage_meter_translations'],
    ['rhyme', 'stage_rhyme_translations'],
    ['theme', 'stage_theme_translations'],
    ['collection', 'stage_collection_translations'],
    ['poem type', 'stage_poem_type_translations'],
    ['feeling', 'stage_feeling_translations'],
    ['word ending', 'stage_word_ending_translations'],
  ])('refuses a locale that misses a %s that is not hidden', (kind, stage) => {
    const sql = Result.getOrThrow(publishSql('en'));
    const check = `RAISE EXCEPTION 'coverage: the % translation misses the ${kind} %', missing_locale, missing_slug;`;
    expect(sql).toContain(check);
    const block = sql.slice(sql.lastIndexOf('DO $$', sql.indexOf(check)), sql.indexOf(check));
    expect(block).toContain(stage);
    expect(sql.indexOf(check)).toBeLessThan(sql.indexOf('INSERT INTO public.published_locales'));
  });

  test('counts only primary poems and poets that are not hidden', () => {
    const sql = Result.getOrThrow(publishSql('en'));
    expect(sql).toContain('p.variant_of_id IS NULL');
    expect(sql).toContain('NOT p.is_hidden');
    expect(sql).toContain('NOT a.is_hidden');
  });

  test('adds the locale and keeps the others', () => {
    const sql = Result.getOrThrow(publishSql('fr'));
    expect(sql).toContain(
      "INSERT INTO public.published_locales (locale) VALUES ('fr') ON CONFLICT DO NOTHING;"
    );
    expect(sql).not.toContain('TRUNCATE');
  });

  test.each(['ar', 'EN', 'en_US', "en'; DROP TABLE poems; --"])('refuses %s', (locale) => {
    expect(Result.isFailure(publishSql(locale))).toBe(true);
  });
});
