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
          [{ poet_slug: 'x', locale: 'en', name: 'Say "hi", friend', nickname: null, bio: 'a\nb' }],
        ],
      ])
    );
    expect(sql).toContain('"x","en","Say ""hi"", friend",,"a\nb"\n\\.');
  });

  test('resolves slugs to ids and fails on a slug that does not exist', () => {
    const sql = loadSql(new Map());
    expect(sql).toContain(
      'SELECT t.id, s.locale, s.name, s.nickname, s.bio FROM stage_poet_translations s JOIN public.poets t ON t.slug = s.poet_slug;'
    );
    expect(sql).toContain(
      "RAISE EXCEPTION 'poet_translations: no poets row has the slug %', missing;"
    );
    expect(sql).toContain(
      'SELECT t.ending, s.locale, s.label, s.description FROM stage_word_ending_translations s JOIN public.word_ending_slugs t ON t.slug = s.ending_slug;'
    );
    expect(sql).toContain(
      'INSERT INTO public.word_glosses (word, locale, gloss) SELECT word, locale, gloss FROM stage_word_glosses;'
    );
  });

  test('fails on a translated poem that has no translated verses', () => {
    const sql = loadSql(new Map());
    expect(sql).toContain(
      "RAISE EXCEPTION 'poem_translations: the poem % has no translated verses', verseless;"
    );
    expect(sql.indexOf('verseless')).toBeLessThan(sql.indexOf('TRUNCATE'));
  });
});
