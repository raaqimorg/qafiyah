import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';

import { loadSql, sqliteSchema, TRANSLATION_TABLES } from './translation-load';

describe('sqliteSchema', () => {
  test('creates one slug-keyed table per Postgres translation table', () => {
    const db = new Database(':memory:');
    db.run(sqliteSchema());
    const names = db
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
      )
      .all()
      .map((row) => row.name);
    expect(names).toEqual(TRANSLATION_TABLES.map((table) => table.name).sort());
    db.run("INSERT INTO poet_translations (poet_slug, locale, name) VALUES ('a', 'en', 'A')");
    expect(() =>
      db.run("INSERT INTO poet_translations (poet_slug, locale, name) VALUES ('a', 'en', 'B')")
    ).toThrow();
    db.close();
  });

  test('can run twice on the same file', () => {
    const db = new Database(':memory:');
    db.run(sqliteSchema());
    expect(() => db.run(sqliteSchema())).not.toThrow();
    db.close();
  });
});

describe('loadSql', () => {
  test('replaces every translation row in one transaction', () => {
    const sql = loadSql(new Map());
    expect(sql.startsWith('BEGIN;\n')).toBe(true);
    expect(sql.endsWith('COMMIT;\n')).toBe(true);
    for (const table of TRANSLATION_TABLES) {
      expect(sql).toContain(`public.${table.name}`);
    }
    expect(sql).toContain('TRUNCATE public.');
    expect(sql.indexOf('INSERT INTO public.poem_translations ')).toBeLessThan(
      sql.indexOf('INSERT INTO public.poem_translation_verses ')
    );
  });

  test('drops the foreign keys around the inserts and adds them back', () => {
    const sql = loadSql(new Map());
    const drop = sql.indexOf("format('ALTER TABLE %s DROP CONSTRAINT %I'");
    const add = sql.indexOf("format('ALTER TABLE %s ADD CONSTRAINT %I %s'");
    expect(sql.indexOf('TRUNCATE public.')).toBeLessThan(drop);
    expect(drop).toBeLessThan(sql.indexOf('INSERT INTO public.'));
    expect(sql.lastIndexOf('INSERT INTO public.')).toBeLessThan(add);
  });

  test('quotes values for CSV and leaves a missing value as NULL', () => {
    const sql = loadSql(
      new Map([
        [
          'poet_translations',
          [
            {
              poet_slug: 'x',
              locale: 'en',
              name: 'Say "hi", friend',
              nickname: null,
              biography: 'a\nb',
            },
          ],
        ],
      ])
    );
    expect(sql).toContain('"x","en","Say ""hi"", friend",,"a\nb"\n\\.');
  });

  test('resolves slugs to ids and fails on a slug that does not exist', () => {
    const sql = loadSql(new Map());
    expect(sql).toContain(
      'SELECT t.id, s.locale, s.name, s.nickname, s.biography FROM stage_poet_translations s JOIN public.poets t ON t.slug = s.poet_slug;'
    );
    expect(sql).toContain(
      "RAISE EXCEPTION 'poet_translations: no poets row has the slug %', missing;"
    );
    expect(sql).toContain(
      'SELECT t.ending, s.locale, s.label, s.description FROM stage_word_ending_translations s JOIN public.word_ending_slugs t ON t.slug = s.ending_slug;'
    );
    expect(sql).toContain(
      'INSERT INTO public.word_meanings (word, locale, meaning) SELECT word, locale, meaning FROM stage_word_meanings;'
    );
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
    const sql = loadSql(new Map());
    const check = `RAISE EXCEPTION 'coverage: the % translation misses the ${kind} %', missing_locale, missing_slug;`;
    expect(sql).toContain(check);
    const block = sql.slice(sql.lastIndexOf('DO $$', sql.indexOf(check)), sql.indexOf(check));
    expect(block).toContain(stage);
    expect(sql.indexOf(check)).toBeLessThan(sql.indexOf('TRUNCATE'));
  });

  test('counts only primary poems and poets that are not hidden', () => {
    const sql = loadSql(new Map());
    expect(sql).toContain('p.variant_of_id IS NULL');
    expect(sql).toContain('NOT p.is_hidden');
    expect(sql).toContain('NOT a.is_hidden');
  });

  test('fills published_locales with every loaded locale', () => {
    const sql = loadSql(new Map());
    expect(sql).toMatch(/TRUNCATE [^;]*public\.published_locales;/);
    expect(sql).toContain(
      'INSERT INTO public.published_locales (locale) SELECT locale FROM stage_locales;'
    );
    expect(sql.indexOf('INSERT INTO public.published_locales')).toBeLessThan(
      sql.indexOf('COMMIT;')
    );
  });
});
