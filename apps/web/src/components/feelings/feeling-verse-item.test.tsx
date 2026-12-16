import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SITE_URL } from '@/lib/constants/config';

import { FeelingVerseItem, verseCopyText } from './feeling-verse-item';

import type { FeelingVerseRow } from '@/lib/server/feelings';

const verse = (overrides: Partial<FeelingVerseRow>): FeelingVerseRow => ({
  parts: ['وَرَدَ الفِراقُ عَلَيَّ يُتلِفُ مُهجَتي', 'يا بَرحَ قَلبي بِالفِراقِ الوارِدِ'],
  position: 1,
  feeling: { name: 'الحزن', slug: 'alhuzn' },
  poem: { title: 'أجدر وأخلق أن ترن عوائدي', slug: 'btmd' },
  poet: { name: 'البحتري', slug: 'abcd', hasAvatar: false, isAnonymous: false },
  era: { name: 'عباسي', slug: 'abbasi' },
  ...overrides,
});

const render = (row: FeelingVerseRow) =>
  renderToStaticMarkup(<FeelingVerseItem verse={row} locale="ar" />);

describe('FeelingVerseItem', () => {
  it('draws the verse as the shared row card, with a press fill', () => {
    const card = /<li class="([^"]*)"/.exec(render(verse({})))?.[1] ?? '';
    expect(card.split(' ')).toEqual(
      expect.arrayContaining(['-mx-2', 'px-2', 'active:bg-surface-pressed'])
    );
  });

  it('names the poet under the verse, and not the era or the poem title', () => {
    const html = render(verse({}));
    expect(html).toContain('البحتري');
    expect(html).not.toContain('عباسي');
    expect(html).not.toContain('أجدر وأخلق أن ترن عوائدي');
  });

  it('copies each half on its own line, a blank line, the poet, and the poem link', () => {
    expect(verseCopyText(verse({}), 'ar')).toBe(
      [
        'وَرَدَ الفِراقُ عَلَيَّ يُتلِفُ مُهجَتي',
        'يا بَرحَ قَلبي بِالفِراقِ الوارِدِ',
        '',
        'البحتري',
        `${SITE_URL}/poems/btmd`,
      ].join('\n')
    );
  });

  it('gives the card a copy button that sits outside the poem link', () => {
    const html = render(verse({}));
    expect(html).toContain('aria-label="نسخ البيت"');
    expect(html).not.toContain('title="');
    expect(html.indexOf('data-copy=')).toBeGreaterThan(html.indexOf('</a>'));
  });

  it('labels every verse with its own feeling', () => {
    expect(render(verse({}))).toContain('الحزن');
    expect(render(verse({ feeling: { name: 'الأسى', slug: 'alasa' } }))).toContain('الأسى');
  });

  it('puts the feeling above the verse, so every verse starts at the same edge', () => {
    const html = render(verse({}));
    expect(html.indexOf('الحزن')).toBeLessThan(html.indexOf('<a'));
    expect(html).not.toContain('grid-cols-[auto');
  });

  it('staggers the two halves of an Arabic verse to opposite edges', () => {
    const html = render(verse({}));
    expect(html).toMatch(/<span[^>]*class="[^"]*text-end[^"]*"[^>]*>يا بَرحَ/);
  });

  it('indents the second half of an English verse on phones and staggers it like Arabic from tablet up', () => {
    const html = renderToStaticMarkup(
      <FeelingVerseItem
        verse={verse({ parts: ['If only you had stayed,', 'or on a sharp edge.'] })}
        locale="en"
      />
    );
    const second = /<span[^>]*class="([^"]*)"[^>]*>or on a sharp edge/.exec(html)?.[1] ?? '';
    expect(second.split(' ')).toContain('ps-6');
    expect(second.split(' ')).toContain('md:text-end');
    expect(second.split(' ')).not.toContain('text-end');
  });

  it('hands the text, and both result labels, to the shared copy script', () => {
    const html = render(verse({}));
    expect(html).toContain('data-copied-label="');
    expect(html).toContain('data-failed-label="');
    expect(html).not.toContain('data-copy-verse');
  });

  it('draws no focus ring on the verse row, which takes no focus itself', () => {
    const row = /<li class="([^"]*)"/.exec(render(verse({})))?.[1] ?? '';
    expect(row.split(' ')).toContain('hover:bg-surface-hover');
    expect(row.split(' ')).not.toContain('focus-ring');
  });

  it('swaps the copy icon for a cross when the copy fails, so color is not the only signal', () => {
    const html = render(verse({}));
    expect(html).toContain('lucide-x');
    expect(html).toMatch(/group-data-failed:opacity-0/);
    expect(html).toMatch(/lucide-x[^"]*"[^>]*|class="[^"]*group-data-failed:opacity-100[^"]*"/);
  });
});

describe('copy script', () => {
  const script = readFileSync(join(import.meta.dirname, '..', 'copy-button-script.astro'), 'utf8');

  it('listens for one attribute and keeps one timing for each result', () => {
    expect(script).toContain('[data-copy]');
    expect(script.match(/_MS = /g)).toHaveLength(2);
  });

  it('announces each result once through one status region and keeps the button name fixed', () => {
    expect(script).toContain("'status'");
    expect(script).toContain('aria-live');
    expect(script.match(/createElement\(/g)).toHaveLength(1);
    expect(script).not.toContain("setAttribute('aria-label'");
  });

  it('adds the status region when the page loads, so the first result is heard', () => {
    expect(script).toMatch(/^\s*const status = document\.createElement\('div'\);/m);
    expect(script).not.toContain('status === undefined');
  });

  it('empties the status region when a result ends, so the same result is heard again', () => {
    const reset = script.slice(script.indexOf('timers.set('));
    expect(reset).toContain("status.textContent = '';");
  });

  it('names the poet with the shared clipped-text utility', () => {
    const html = render(verse({}));
    expect(html).toMatch(/<p class="[^"]*truncate-ink[^"]*">البحتري/);
    expect(html).not.toMatch(/class="(?:[^" ]+ )*truncate(?: [^"]*)?"/);
  });

  it('reports a failed copy instead of ignoring it', () => {
    expect(script).toContain('failedLabel');
    expect(script).not.toContain('() => undefined');
  });
});
