import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CardList } from './card-list';

describe('CardList', () => {
  it('shows the empty text as a state message outside the columns', () => {
    const html = renderToStaticMarkup(<CardList items={[]} emptyText="No poets" />);
    expect(html).toContain('No poets');
    expect(html).not.toContain('columns-1');
    expect(html).toContain('rounded-lg border');
  });

  it('lays the cards out in columns', () => {
    const html = renderToStaticMarkup(
      <CardList items={[{ title: 'a', subtitle: 'b', href: '/a' }]} emptyText="No poets" />
    );
    expect(html).toContain('columns-1');
    expect(html).not.toContain('No poets');
  });
});
