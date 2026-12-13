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
    columns: [LOCALE, text('name', true), text('nickname'), text('bio')],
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
    name: 'word_glosses',
    reference: null,
    columns: [text('word', true), LOCALE, text('gloss', true)],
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

const VERSELESS_CHECK_SQL = [
  'DO $$ DECLARE verseless text; BEGIN',
  '  SELECT t.poem_slug INTO verseless FROM stage_poem_translations t WHERE NOT EXISTS (SELECT 1 FROM stage_poem_translation_verses v WHERE v.poem_slug = t.poem_slug AND v.locale = t.locale) LIMIT 1;',
  "  IF verseless IS NOT NULL THEN RAISE EXCEPTION 'poem_translations: the poem % has no translated verses', verseless; END IF;",
  'END $$;',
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
    ...VERSELESS_CHECK_SQL,
    `TRUNCATE ${TRANSLATION_TABLES.map((table) => `public.${table.name}`).join(', ')};`,
    ...foreignKeys.drop,
    ...TRANSLATION_TABLES.map((table) => insertSql(table)),
    ...foreignKeys.add,
    'COMMIT;',
    '',
  ].join('\n');
}
