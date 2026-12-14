import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

const BANNED = [
  /gap-\[calc\(/g,
  /min-w-\[min\(/g,
  /@min-\[\d+px\]/g,
  /p[bt]-\[env\(/g,
  /grid-rows-\[/g,
  /grid-cols-\[minmax\(0,1fr\)\]/g,
  /h-\[\d+svh\]/g,
  /after:absolute after:inset-0 focus-visible:after:ring/g,
  /\bleading-\[/g,
  /\bleading-(?:none|tight|snug|normal|relaxed|loose)\b/g,
];

describe('arbitrary values', () => {
  it('names every layout value that the design tokens cover instead of writing it inline', () => {
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(
      (file) => /\.(tsx?|astro)$/.test(file) && !/\.test\.tsx?$/.test(file)
    );
    const offenders = files.flatMap((file) => {
      const body = readFileSync(join(SRC, file), 'utf8');
      return BANNED.flatMap((pattern) =>
        [...body.matchAll(pattern)].map((match) => `${file}: ${match[0]}`)
      );
    });
    expect(offenders).toEqual([]);
  });
});
