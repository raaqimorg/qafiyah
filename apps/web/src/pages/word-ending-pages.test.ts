import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

describe('word ending pages', () => {
  it('build every card with ListCard instead of the card class strings', () => {
    const page = read('words/[slug].astro');
    expect(page).toContain('ListCard');
    expect(page).not.toContain('LIST_CARD_CLASS');
    expect(page).not.toContain('LIST_CARD_SUBTITLE_CLASS');
  });

  it('has no break-inside-avoid in a grid and no padding inside the gap column', () => {
    const page = read('words/[slug].astro');
    expect(page).not.toContain('break-inside-avoid');
    expect(page).not.toContain('pt-8');
  });
});

describe('list page body', () => {
  it('names its empty variants like StateMessage and has no contentGap prop', () => {
    const body = read('../components/list-page-body.astro');
    expect(body).toContain("'empty' | 'error'");
    expect(body).not.toContain('muted');
    expect(body).not.toContain('contentGap');
  });
});
