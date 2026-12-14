import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('prose copy', () => {
  it('never ends a line of words right before a line that opens with an expression, which drops the space between them', () => {
    const root = import.meta.dirname;
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) =>
      file.endsWith('.astro')
    );
    const offenders = files.flatMap((file) => {
      const body = readFileSync(join(root, file), 'utf8').split('---').slice(2).join('---');
      return [...body.matchAll(/[\p{L},]\n\s*\{(?!\/)/gu)].map(
        (match) => `${file}: ${match[0].trim()}`
      );
    });
    expect(offenders).toEqual([]);
  });
});
