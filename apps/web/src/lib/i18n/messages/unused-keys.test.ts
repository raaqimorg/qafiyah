import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { en } from './en';

const SRC = join(import.meta.dirname, '..', '..', '..');
const CATALOG_FILES = [
  'lib/i18n/messages/ar.ts',
  'lib/i18n/messages/en.ts',
  'lib/i18n/messages/types.ts',
  'lib/constants/copy.ts',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path);
    return /\.(tsx?|astro)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function leafPaths(value: object, path: string[] = []): string[][] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object' && child !== null
      ? leafPaths(child, [...path, key])
      : [[...path, key]]
  );
}

describe('message catalogs', () => {
  it('holds no key that no code reads', () => {
    const readers = sourceFiles(SRC)
      .filter((path) => !CATALOG_FILES.some((catalog) => path.endsWith(catalog)))
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');
    const unused = leafPaths(en)
      .filter((path) => !new RegExp(`\\b${path.at(-1)}\\b`).test(readers))
      .map((path) => path.join('.'));
    expect(unused).toEqual([]);
  });
});
