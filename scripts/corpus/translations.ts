#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { ROOT } from '../lib/root';

import {
  fileColumnNames,
  loadSql,
  sqliteSchema,
  TRANSLATION_TABLES,
  type Row,
} from './translation-load';

const DEFAULT_FILE = 'data/translations/translations.sqlite';
const DEFAULT_DIR = 'reports/translations';
const USAGE = 'usage: translations.ts init [file.sqlite] | sql [file.sqlite] [dir]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function init(file: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const db = new Database(file, { create: true });
  db.run(sqliteSchema());
  db.close();
  console.log(`${file} has every translation table`);
}

async function writeSql(file: string, dir: string): Promise<void> {
  if (!existsSync(file)) fail(`${file} does not exist; run init first`);
  const db = new Database(file, { readonly: true });
  const rows = new Map<string, Row[]>();
  for (const table of TRANSLATION_TABLES) {
    const names = fileColumnNames(table);
    rows.set(
      table.name,
      db
        .query<Row, []>(
          `SELECT ${names.join(', ')} FROM ${table.name} ORDER BY ${table.key.join(', ')}`
        )
        .all()
    );
  }
  db.close();
  await mkdir(dir, { recursive: true });
  const out = join(dir, 'translations.sql');
  await Bun.write(out, loadSql(rows));
  for (const [name, list] of rows) if (list.length > 0) console.log(`${name}: ${list.length}`);
  console.log(`wrote ${out}`);
}

const [mode, first, second] = Bun.argv.slice(2);
const file = resolve(ROOT, first ?? DEFAULT_FILE);
const MODES: Record<string, () => Promise<void>> = {
  init: async () => await init(file),
  sql: async () => await writeSql(file, resolve(ROOT, second ?? DEFAULT_DIR)),
};
await (MODES[mode ?? ''] ?? (() => fail(USAGE)))();
