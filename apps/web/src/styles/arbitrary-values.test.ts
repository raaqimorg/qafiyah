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
  /\bmax-w-(?:xs|sm|md|lg|xl|[2-7]xl)\b/g,
  /\bfont-(?:thin|extralight|light|medium|semibold|bold|extrabold|black)\b/g,
  /\bshadow-(?:2xs|xs|sm|md|lg|xl|2xl|inner)\b/g,
  /\brounded-(?:xl|2xl|3xl|4xl)\b/g,
  /\b(?:text|bg|border|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g,
  /\btext-opacity-/g,
  /\blist-\[/g,
  /\bbg-highlight\/\d+/g,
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
