import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CARD_LIST_CLASS, CardList } from './card-list';

describe('CardList', () => {
  it('shows the empty text as a state message outside the columns', () => {
    const html = renderToStaticMarkup(<CardList items={[]} emptyText="No poets" />);
    expect(html).toContain('No poets');
    expect(html).not.toContain('columns-1');
    expect(html).toContain('rounded-lg border');
  });

  it('renders the cards in the shared grid', () => {
    const html = renderToStaticMarkup(
      <CardList items={[{ title: 'a', subtitle: 'b', href: '/a' }]} emptyText="No poets" />
    );
    expect(html).toContain('sm:grid-cols-2');
    expect(html).not.toContain('No poets');
  });

  it('lays the cards in a grid of at most two columns, so each row lines up', () => {
    expect(CARD_LIST_CLASS).toContain('grid');
    expect(CARD_LIST_CLASS).toContain('sm:grid-cols-2');
    expect(CARD_LIST_CLASS).not.toMatch(/columns-|grid-cols-3/);
  });
});
