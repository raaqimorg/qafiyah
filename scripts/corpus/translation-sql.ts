import { Result } from 'effect';

type Column = {
  readonly name: string;
  readonly type: 'text' | 'integer';
  readonly required: boolean;
};

type Reference = {
  readonly column: string;
  readonly table: string;
  readonly select: string;
  readonly into: string;
};

export type TranslationTable = {
  readonly name: string;
  readonly reference: Reference | null;
  readonly columns: readonly Column[];
  readonly key: readonly string[];
};

const text = (name: string, required = false): Column => ({ name, type: 'text', required });
const LOCALE = text('locale', true);

function bySlug(entity: string, table: string): Reference {
  return { column: `${entity}_slug`, table, select: 'id', into: `${entity}_id` };
}

function termTable(entity: string, table: string): TranslationTable {
  return {
    name: `${entity}_translations`,
    reference: bySlug(entity, table),
    columns: [LOCALE, text('name', true), text('description')],
    key: [`${entity}_slug`, 'locale'],
  };
}

export const TRANSLATION_TABLES: readonly TranslationTable[] = [
  {
    name: 'poet_translations',
    reference: bySlug('poet', 'poets'),
    columns: [LOCALE, text('name', true), text('nickname'), text('biography')],
    key: ['poet_slug', 'locale'],
  },
  {
    name: 'poem_translations',
    reference: bySlug('poem', 'poems'),
    columns: [LOCALE, text('title', true), text('translator'), text('source')],
    key: ['poem_slug', 'locale'],
  },
  {
    name: 'poem_translation_verses',
    reference: bySlug('poem', 'poems'),
    columns: [LOCALE, { name: 'position', type: 'integer', required: true }, text('content', true)],
    key: ['poem_slug', 'locale', 'position'],
  },
  termTable('era', 'eras'),
  termTable('meter', 'meters'),
  termTable('rhyme', 'rhymes'),
  termTable('theme', 'themes'),
  termTable('collection', 'collections'),
  termTable('poem_type', 'poem_types'),
  termTable('feeling', 'feelings'),
  {
    name: 'word_ending_translations',
    reference: {
      column: 'ending_slug',
      table: 'word_ending_slugs',
      select: 'ending',
      into: 'ending',
    },
    columns: [LOCALE, text('label'), text('description', true)],
    key: ['ending_slug', 'locale'],
  },
  {
    name: 'word_meanings',
    reference: null,
    columns: [text('word', true), LOCALE, text('meaning', true)],
    key: ['word', 'locale'],
  },
];

type Row = Readonly<Record<string, string | number | null>>;

function fileColumns(table: TranslationTable): Column[] {
  return table.reference === null
    ? [...table.columns]
    : [text(table.reference.column, true), ...table.columns];
}

function csvField(value: string | number | null): string {
  if (value === null) return '';
  return `"${String(value).replaceAll('"', '""')}"`;
}

const COPY_END_LINE = /^\\\.\r?$/mu;

function copyEndProblem(table: TranslationTable, rows: readonly Row[]): string | undefined {
  const names = fileColumns(table).map((column) => column.name);
  for (const row of rows) {
    const name = names.find((candidate) => COPY_END_LINE.test(String(row[candidate] ?? '')));
    if (name !== undefined) {
      return `${table.name}.${name} of ${String(row[names[0] ?? ''])} has a line that is only \\., which ends the COPY data`;
    }
  }
  return undefined;
}

function stageName(table: TranslationTable): string {
  return `stage_${table.name}`;
}

function stageSql(table: TranslationTable, rows: readonly Row[]): string[] {
  const columns = fileColumns(table);
  const names = columns.map((column) => column.name);
  const definition = columns
    .map((column) => `${column.name} ${column.type === 'integer' ? 'integer' : 'text'}`)
    .join(', ');
  const data = rows
    .map((row) => `${names.map((name) => csvField(row[name] ?? null)).join(',')}\n`)
    .join('');
  return [
    `CREATE TEMP TABLE ${stageName(table)} (${definition}) ON COMMIT DROP;`,
    `COPY ${stageName(table)} (${names.join(', ')}) FROM STDIN WITH (FORMAT csv);`,
    `${data}\\.`,
  ];
}

function missingCheckSql(table: TranslationTable): string[] {
  const reference = table.reference;
  if (reference === null) return [];
  return [
    'DO $$ DECLARE missing text; BEGIN',
    `  SELECT s.${reference.column} INTO missing FROM ${stageName(table)} s LEFT JOIN public.${reference.table} t ON t.slug = s.${reference.column} WHERE t.slug IS NULL LIMIT 1;`,
    `  IF missing IS NOT NULL THEN RAISE EXCEPTION '${table.name}: no ${reference.table} row has the slug %', missing; END IF;`,
    'END $$;',
  ];
}

function databaseKey(table: TranslationTable): string[] {
  return table.key.map((name) => (name === table.reference?.column ? table.reference.into : name));
}

function stagedRows(table: TranslationTable, names: readonly string[]): string {
  const reference = table.reference;
  if (reference === null) {
    return `SELECT ${names.join(', ')} FROM ${stageName(table)}`;
  }
  const selected = names.map((name) => `s.${name}`).join(', ');
  return `SELECT t.${reference.select}, ${selected} FROM ${stageName(table)} s JOIN public.${reference.table} t ON t.slug = s.${reference.column}`;
}

function upsertSql(table: TranslationTable, written: readonly string[]): string {
  const key = databaseKey(table);
  const names = table.columns
    .map((column) => column.name)
    .filter((name) => written.includes(name) || key.includes(name));
  const into = table.reference === null ? names : [table.reference.into, ...names];
  const updates = names.filter((name) => !key.includes(name));
  const conflict =
    updates.length === 0
      ? 'DO NOTHING'
      : `DO UPDATE SET ${updates.map((name) => `${name} = EXCLUDED.${name}`).join(', ')}`;
  return `INSERT INTO public.${table.name} (${into.join(', ')}) ${stagedRows(table, names)} ON CONFLICT (${key.join(', ')}) ${conflict};`;
}

function updateSql(
  table: TranslationTable,
  reference: Reference,
  written: readonly string[]
): string {
  const key = databaseKey(table);
  const sets = written.map((name) => `${name} = s.${name}`).join(', ');
  const matches = key
    .map((name) =>
      name === reference.into ? `x.${name} = t.${reference.select}` : `x.${name} = s.${name}`
    )
    .join(' AND ');
  return `UPDATE public.${table.name} x SET ${sets} FROM ${stageName(table)} s JOIN public.${reference.table} t ON t.slug = s.${reference.column} WHERE ${matches};`;
}

function replaceVersesSql(): string {
  return 'DELETE FROM public.poem_translation_verses v USING (SELECT DISTINCT t.id, s.locale FROM stage_poem_translation_verses s JOIN public.poems t ON t.slug = s.poem_slug) d WHERE v.poem_id = d.id AND v.locale = d.locale;';
}

export type Write = {
  readonly table: string;
  readonly rows: readonly Row[];
  readonly columns: readonly string[];
  readonly mode: 'upsert' | 'update' | 'replace';
};

function writeStatements(
  write: Write
): Result.Result<{ table: TranslationTable; statements: string[] }, string> {
  const table = TRANSLATION_TABLES.find((candidate) => candidate.name === write.table);
  if (table === undefined) return Result.fail(`no translation table is named ${write.table}`);
  const known = new Set(table.columns.map((column) => column.name));
  const unknown = write.columns.find((name) => !known.has(name));
  if (unknown !== undefined) return Result.fail(`${table.name} has no column ${unknown}`);
  const reference = table.reference;
  if (write.mode === 'update') {
    if (reference === null) return Result.fail(`${table.name} has no slug to update by`);
    return Result.succeed({ table, statements: [updateSql(table, reference, write.columns)] });
  }
  if (write.mode === 'replace') {
    if (table.name !== 'poem_translation_verses') {
      return Result.fail(`only poem_translation_verses can be replaced, not ${table.name}`);
    }
    return Result.succeed({
      table,
      statements: [replaceVersesSql(), upsertSql(table, write.columns)],
    });
  }
  return Result.succeed({ table, statements: [upsertSql(table, write.columns)] });
}

export function writeSql(writes: readonly Write[]): Result.Result<string, string> {
  const staged: string[] = [];
  const checks: string[] = [];
  const statements: string[] = [];
  for (const write of writes) {
    const written = writeStatements(write);
    if (Result.isFailure(written)) return Result.fail(written.failure);
    const { table } = written.success;
    const problem = copyEndProblem(table, write.rows);
    if (problem !== undefined) return Result.fail(problem);
    staged.push(...stageSql(table, write.rows));
    checks.push(...missingCheckSql(table));
    statements.push(...written.success.statements);
  }
  return Result.succeed(['BEGIN;', ...staged, ...checks, ...statements, 'COMMIT;', ''].join('\n'));
}

const SHOWN_POEMS =
  'public.poems p JOIN public.poets a ON a.id = p.poet_id WHERE NOT p.is_hidden AND NOT a.is_hidden AND p.variant_of_id IS NULL';

function missingRow(kind: string, query: string): string[] {
  return [
    'DO $$ DECLARE missing_locale text; missing_slug text; BEGIN',
    `  ${query} LIMIT 1;`,
    `  IF missing_slug IS NOT NULL THEN RAISE EXCEPTION 'coverage: the % translation misses the ${kind} %', missing_locale, missing_slug; END IF;`,
    'END $$;',
  ];
}

function missingEntity(kind: string, stage: string, column: string, required: string): string[] {
  return missingRow(
    kind,
    `SELECT l.locale, x.slug INTO missing_locale, missing_slug FROM stage_locales l CROSS JOIN (${required}) x WHERE NOT EXISTS (SELECT 1 FROM ${stage} s WHERE s.${column} = x.slug AND s.locale = l.locale)`
  );
}

function missingTerm(kind: string, entity: string, table: string): string[] {
  return missingEntity(
    kind,
    `stage_${entity}_translations`,
    `${entity}_slug`,
    `SELECT slug FROM public.${table}`
  );
}

const COVERAGE_CHECK_SQL = [
  ...missingEntity(
    'poem',
    'stage_poem_translations',
    'poem_slug',
    `SELECT p.slug FROM ${SHOWN_POEMS}`
  ),
  ...missingRow(
    'verses of the poem',
    `SELECT m.locale, m.slug INTO missing_locale, missing_slug FROM (SELECT l.locale, p.slug, p.verse_count::bigint AS n FROM stage_locales l CROSS JOIN ${SHOWN_POEMS} EXCEPT SELECT locale, poem_slug, count(*) FROM stage_poem_translation_verses GROUP BY locale, poem_slug) m`
  ),
  ...missingEntity(
    'poet',
    'stage_poet_translations',
    'poet_slug',
    'SELECT a.slug FROM public.poets a WHERE NOT a.is_hidden'
  ),
  ...missingRow(
    'biography of the poet',
    "SELECT l.locale, a.slug INTO missing_locale, missing_slug FROM stage_locales l CROSS JOIN public.poets a WHERE NOT a.is_hidden AND coalesce(a.biography, '') <> '' AND NOT EXISTS (SELECT 1 FROM stage_poet_translations s WHERE s.poet_slug = a.slug AND s.locale = l.locale AND coalesce(s.biography, '') <> '')"
  ),
  ...missingTerm('era', 'era', 'eras'),
  ...missingTerm('meter', 'meter', 'meters'),
  ...missingTerm('rhyme', 'rhyme', 'rhymes'),
  ...missingTerm('theme', 'theme', 'themes'),
  ...missingTerm('collection', 'collection', 'collections'),
  ...missingTerm('poem type', 'poem_type', 'poem_types'),
  ...missingTerm('feeling', 'feeling', 'feelings'),
  ...missingEntity(
    'word ending',
    'stage_word_ending_translations',
    'ending_slug',
    'SELECT slug FROM public.word_endings WHERE parent_ending IS NULL'
  ),
];

const LOCALE_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;

function liveViewSql(table: TranslationTable, locale: string): string {
  const names = table.columns.map((column) => `x.${column.name}`).join(', ');
  const reference = table.reference;
  const source =
    reference === null
      ? `SELECT ${names} FROM public.${table.name} x`
      : `SELECT r.slug AS ${reference.column}, ${names} FROM public.${table.name} x JOIN public.${reference.table} r ON r.${reference.select} = x.${reference.into}`;
  return `CREATE TEMP VIEW ${stageName(table)} AS ${source} WHERE x.locale = '${locale}';`;
}

export function publishSql(locale: string): Result.Result<string, string> {
  if (!LOCALE_PATTERN.test(locale) || locale === 'ar') {
    return Result.fail(`${locale} is not a translation locale`);
  }
  return Result.succeed(
    [
      'BEGIN;',
      ...TRANSLATION_TABLES.map((table) => liveViewSql(table, locale)),
      `CREATE TEMP TABLE stage_locales ON COMMIT DROP AS SELECT '${locale}'::text AS locale;`,
      ...COVERAGE_CHECK_SQL,
      `INSERT INTO public.published_locales (locale) VALUES ('${locale}') ON CONFLICT DO NOTHING;`,
      'COMMIT;',
      '',
    ].join('\n')
  );
}
