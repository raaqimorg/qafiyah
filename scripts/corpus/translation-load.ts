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

export type Row = Readonly<Record<string, string | number | null>>;

function fileColumns(table: TranslationTable): Column[] {
  return table.reference === null
    ? [...table.columns]
    : [text(table.reference.column, true), ...table.columns];
}

export function sqliteSchema(): string {
  return TRANSLATION_TABLES.map((table) => {
    const columns = fileColumns(table).map(
      (column) =>
        `  ${column.name} ${column.type === 'integer' ? 'INTEGER' : 'TEXT'}${column.required ? ' NOT NULL' : ''}`
    );
    return `CREATE TABLE IF NOT EXISTS ${table.name} (\n${[...columns, `  PRIMARY KEY (${table.key.join(', ')})`].join(',\n')}\n);\n`;
  }).join('\n');
}

export function fileColumnNames(table: TranslationTable): string[] {
  return fileColumns(table).map((column) => column.name);
}

function csvField(value: string | number | null): string {
  if (value === null) return '';
  return `"${String(value).replaceAll('"', '""')}"`;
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
    `ANALYZE ${stageName(table)};`,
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

const LOCALES_SQL = `CREATE TEMP TABLE stage_locales ON COMMIT DROP AS ${TRANSLATION_TABLES.map(
  (table) => `SELECT locale FROM ${stageName(table)}`
).join(' UNION ')};`;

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

function insertSql(table: TranslationTable): string {
  const names = table.columns.map((column) => column.name);
  const reference = table.reference;
  if (reference === null) {
    return `INSERT INTO public.${table.name} (${names.join(', ')}) SELECT ${names.join(', ')} FROM ${stageName(table)};`;
  }
  const selected = names.map((name) => `s.${name}`).join(', ');
  return `INSERT INTO public.${table.name} (${reference.into}, ${names.join(', ')}) SELECT t.${reference.select}, ${selected} FROM ${stageName(table)} s JOIN public.${reference.table} t ON t.slug = s.${reference.column};`;
}

function eachForeignKeySql(statement: string): string[] {
  return [
    'DO $$ DECLARE k record; BEGIN',
    `  FOR k IN SELECT * FROM stage_foreign_keys LOOP EXECUTE ${statement}; END LOOP;`,
    'END $$;',
  ];
}

function foreignKeySql(): { drop: string[]; add: string[] } {
  const relations = TRANSLATION_TABLES.map((table) => `'public.${table.name}'::regclass`).join(
    ', '
  );
  return {
    drop: [
      `CREATE TEMP TABLE stage_foreign_keys ON COMMIT DROP AS SELECT conrelid::regclass::text AS relation, conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype = 'f' AND conrelid IN (${relations});`,
      ...eachForeignKeySql("format('ALTER TABLE %s DROP CONSTRAINT %I', k.relation, k.name)"),
    ],
    add: eachForeignKeySql(
      "format('ALTER TABLE %s ADD CONSTRAINT %I %s', k.relation, k.name, k.definition)"
    ),
  };
}

export function loadSql(rows: ReadonlyMap<string, readonly Row[]>): string {
  const foreignKeys = foreignKeySql();
  return [
    'BEGIN;',
    ...TRANSLATION_TABLES.flatMap((table) => stageSql(table, rows.get(table.name) ?? [])),
    ...TRANSLATION_TABLES.flatMap((table) => missingCheckSql(table)),
    LOCALES_SQL,
    'ANALYZE stage_locales;',
    ...COVERAGE_CHECK_SQL,
    `TRUNCATE ${TRANSLATION_TABLES.map((table) => `public.${table.name}`).join(', ')}, public.published_locales;`,
    ...foreignKeys.drop,
    ...TRANSLATION_TABLES.map((table) => insertSql(table)),
    'INSERT INTO public.published_locales (locale) SELECT locale FROM stage_locales;',
    ...foreignKeys.add,
    'COMMIT;',
    '',
  ].join('\n');
}
