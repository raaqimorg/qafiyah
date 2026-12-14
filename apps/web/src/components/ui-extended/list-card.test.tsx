import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  LIST_CARD_CLASS,
  LIST_CARD_SUBTITLE_CLASS,
  LIST_CARD_TITLE_CLASS,
  ListCard,
} from './list-card';

describe('ListCard', () => {
  it('keeps a long title on one line in the two-column grid and lets it wrap to two lines in the one column on phones', () => {
    const html = renderToStaticMarkup(
      <ListCard title="Had Qass of Ukaz lent me his eloquence" subtitle="Ibn Matruh" href="/x" />
    );
    const title = /<span[^>]*>Had Qass/.exec(html)?.[0] ?? '';
    expect(title).toContain('sm:truncate-ink');
    expect(title).toContain('max-sm:line-clamp-2');
  });

  it('keeps a long poet name on one line', () => {
    const html = renderToStaticMarkup(
      <ListCard title="t" subtitle="Abd al-Samad ibn al-Muaddhal" href="/x" />
    );
    const subtitle = /<p[^>]*>Abd al-Samad/.exec(html)?.[0] ?? '';
    expect(subtitle).toContain('truncate-ink');
    expect(subtitle).not.toContain('line-clamp');
  });

  it('exports the card, title, and subtitle classes it renders, for lists built in .astro files', () => {
    const html = renderToStaticMarkup(<ListCard title="T" subtitle="S" href="/x" />);
    expect(html).toContain(`class="${LIST_CARD_CLASS}"`);
    expect(html).toContain(`class="${LIST_CARD_TITLE_CLASS}"`);
    expect(html).toContain(`class="${LIST_CARD_SUBTITLE_CLASS}"`);
  });

  it('fills the card with the pressed surface while pressed', () => {
    expect(LIST_CARD_CLASS).toContain('active:bg-surface-pressed');
  });
});
