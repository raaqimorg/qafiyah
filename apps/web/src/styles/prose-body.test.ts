import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HEADING, INLINE_LINK, PROSE } from '@/lib/constants/design-tokens';

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const block = css.slice(css.indexOf('@utility prose-body {'));

function applied(selector: string): string[] {
  const escaped = selector.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped} \\{\\s*@apply ([^;]+);`).exec(block);
  return (match?.[1] ?? '').split(/\s+/).sort();
}

const classes = (value: string): string[] => value.split(/\s+/).sort();

describe('prose-body', () => {
  it('styles markdown headings like the page title and section heading', () => {
    expect(applied('& h1')).toEqual(classes(HEADING.page));
    expect(applied('& h2')).toEqual(classes(`${HEADING.section} mt-8`));
  });

  it('styles markdown paragraphs and list items like prose paragraphs', () => {
    expect(applied('& :is(p, li)')).toEqual(classes(PROSE.paragraph));
  });

  it('styles markdown links like inline links', () => {
    expect(applied('& a')).toEqual(classes(INLINE_LINK));
  });
});
