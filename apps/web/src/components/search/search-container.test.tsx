import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SearchWithProviders } from './search-with-providers';

import type { SearchFilterOptions } from '@/lib/constants/taxonomy-data';

const NO_OPTIONS: SearchFilterOptions = {
  eras: [],
  meters: [],
  rhymes: [],
  themes: [],
  poemTypes: [],
  collections: [],
};

describe('SearchContainer', () => {
  it('marks the search field and its tools as a named search landmark', () => {
    const html = renderToStaticMarkup(
      <SearchWithProviders locale="en" filterOptions={NO_OPTIONS} />
    );
    expect(html).toMatch(/<div[^>]*role="search"[^>]*aria-label="Search"/);
  });
});
