import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/messages';

import { PoetPoemFilters } from './poet-poem-filters';

import type { PoetFacets } from '@/lib/api/result-types';
import type { PoetFilterSelection } from '@/lib/poets/poet-filters';

const row = (slug: string) => ({ slug, name: slug, poemCount: 3 });
const FACETS: PoetFacets = {
  meters: [row('a'), row('b')],
  rhymes: [row('c'), row('d')],
  themes: [row('e'), row('f')],
};
const NONE: PoetFilterSelection = { meter: [], rhyme: [], theme: [] };

const render = (selected: PoetFilterSelection) =>
  renderToStaticMarkup(
    <PoetPoemFilters
      facets={FACETS}
      selected={selected}
      clearHref="/poets/x"
      onApply={() => {}}
      onClearClick={() => {}}
    />
  );

describe('PoetPoemFilters', () => {
  const text = messagesFor('ar').search;

  it('starts collapsed behind the filters button when no filter is on', () => {
    const html = render(NONE);
    expect(html).toContain('data-filters-toggle');
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="poet-filters"/);
    expect(html).toContain(text.filtersTitle);
    expect(html).not.toContain(text.metersLabel);
  });

  it('starts open when a filter is on, so the reader sees what narrows the list', () => {
    const html = render({ ...NONE, meter: ['a'] });
    expect(html).toMatch(/aria-expanded="true"[^>]*aria-controls="poet-filters"/);
    expect(html).toContain('id="poet-filters"');
    for (const label of [text.metersLabel, text.themesLabel, text.rhymesLabel]) {
      expect(html).toContain(label);
    }
  });
});
