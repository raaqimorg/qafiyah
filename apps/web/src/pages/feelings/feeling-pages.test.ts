import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, '[slug].astro'), 'utf8');

describe('the feeling page', () => {
  it('lets the count drop below a long feeling name instead of spilling out of the row', () => {
    const row = /<div class="([^"]*)">\s*<h1 class=\{HEADING\.label\}>/.exec(source)?.[1] ?? '';
    expect(row.split(' ')).toEqual(expect.arrayContaining(['flex', 'flex-wrap']));
  });

  it('marks the verses section, and says when the feeling has no deeper feelings to pick', () => {
    expect(source).toMatch(
      /<section\s+id="feeling-verses"\s+tabindex="-1"\s+data-leaf=\{feeling\.children\.length === 0 \? '' : undefined\}/
    );
  });

  it('takes the reader to the verses after a page change, or after picking a feeling with no deeper level', () => {
    const script = readFileSync(
      join(import.meta.dirname, '../../components/feelings/feeling-navigation.astro'),
      'utf8'
    );
    expect(script).toContain("addEventListener('astro:page-load'");
    expect(script).toContain('scrollToList');
    expect(script).toMatch(/rel === 'next' \|\| [a-z]+\.rel === 'prev'/);
    expect(script).toContain("'leaf' in verses.dataset");
  });
});

describe('the feelings pages', () => {
  it('share one page wrapper instead of repeating its class string', () => {
    for (const page of ['index.astro', '[slug].astro']) {
      expect(readFileSync(join(import.meta.dirname, page), 'utf8')).not.toContain(
        'max-w-(--container-reading)'
      );
    }
  });
});
