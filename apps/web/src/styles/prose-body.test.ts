import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { textLinkVariants } from '@/components/ui/text-link';
import { HEADING, PROSE } from '@/lib/constants/design-tokens';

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
    expect(applied('& a')).toEqual(classes(textLinkVariants()));
  });

  it('keeps the touch area of a link in running text inside its own line, so a tap never opens the link on the next line', () => {
    expect(block).toMatch(
      /& :is\(p, li\) a::before \{\s*@media \(pointer: coarse\) \{\s*inset-block: calc\(\(100% - 1lh\) \/ 2\);/
    );
  });
});
