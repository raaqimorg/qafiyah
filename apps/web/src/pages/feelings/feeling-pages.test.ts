import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, '[slug].astro'), 'utf8');

describe('the feeling page', () => {
  it('lets the count drop below a long feeling name instead of spilling out of the row', () => {
    const row = /<div class="([^"]*)">\s*<h1 class=\{HEADING\.label\}>/.exec(source)?.[1] ?? '';
    expect(row.split(' ')).toEqual(expect.arrayContaining(['flex', 'flex-wrap']));
  });
});
