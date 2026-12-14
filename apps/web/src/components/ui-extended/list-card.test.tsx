import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  LIST_CARD_CLASS,
  LIST_CARD_SUBTITLE_CLASS,
  LIST_CARD_TITLE_CLASS,
  ListCard,
} from './list-card';

describe('ListCard', () => {
  it('wraps a long title over several lines instead of cutting it to one', () => {
    const html = renderToStaticMarkup(
      <ListCard title="Had Qass of Ukaz lent me his eloquence" subtitle="Ibn Matruh" href="/x" />
    );
    const title = /<span[^>]*>Had Qass/.exec(html)?.[0] ?? '';
    expect(title).toContain('line-clamp-(--title-clamp)');
    expect(title).not.toContain('truncate-ink');
  });

  it('wraps a long poet name to two lines', () => {
    const html = renderToStaticMarkup(
      <ListCard title="t" subtitle="Abd al-Samad ibn al-Muaddhal" href="/x" />
    );
    const subtitle = /<p[^>]*>Abd al-Samad/.exec(html)?.[0] ?? '';
    expect(subtitle).toContain('line-clamp-2');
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

describe('LIST_CARD_TITLE_CLASS', () => {
  it('clamps the title at the per-language line count', () => {
    expect(LIST_CARD_TITLE_CLASS).toContain('line-clamp-(--title-clamp)');
  });
});
