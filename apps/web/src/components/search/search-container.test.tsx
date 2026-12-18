import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { resultsFocusTarget, shouldFocusResults } from './search-container';
import { SearchWithProviders } from './search-with-providers';

import type { SearchFilterOptions } from '@/lib/search/filter-options';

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
      <SearchWithProviders locale="en" filterOptions={NO_OPTIONS} serverSearch="" />
    );
    expect(html).toMatch(/<div[^>]*role="search"[^>]*aria-label="Search"/);
  });

  it('offers no search-by-feeling link', () => {
    const html = renderToStaticMarkup(
      <SearchWithProviders locale="en" filterOptions={NO_OPTIONS} serverSearch="" />
    );
    expect(html).not.toContain('/feelings');
  });
});

describe('the server render of the search island', () => {
  const html = renderToStaticMarkup(
    <SearchWithProviders locale="ar" filterOptions={NO_OPTIONS} serverSearch="" />
  );

  it('renders the idle spacer and an empty field for the bare home page', () => {
    expect(html).toContain('h-home-idle');
    expect(html).toContain('value=""');
  });

  it('lets the field take typing before the island hydrates', () => {
    expect(html).toMatch(/<input[^>]*type="search"/);
    expect(html).not.toMatch(/<input[^>]*readOnly/);
  });

  it('lets the filters button wrap its label', () => {
    expect(html.match(/min-h-control-lg/g)).toHaveLength(1);
    expect(html.match(/whitespace-normal/g)).toHaveLength(1);
  });

  it('breaks the home title inside a narrow screen', () => {
    expect(html).toMatch(/<p class="[^"]*text-display[^"]*wrap-anywhere/);
  });
});

describe('search status region', () => {
  it('keeps the result count while a section loads more, so the count is not read twice', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(new URL('./search-container.tsx', import.meta.url), 'utf8');
    expect(source).not.toContain('fetchingMoreAnnouncement');
  });
});

describe('shouldFocusResults', () => {
  it('moves focus to the results only when focus is on the search field or on nothing', () => {
    expect(shouldFocusResults({ tagName: 'BODY' })).toBe(true);
    expect(shouldFocusResults(null)).toBe(true);
    expect(shouldFocusResults({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(shouldFocusResults({ tagName: 'BUTTON', type: 'button' })).toBe(false);
    expect(shouldFocusResults({ tagName: 'A' })).toBe(false);
  });
});

describe('resultsFocusTarget', () => {
  it('sends focus to the poets heading, then the poems heading, then the no-results message', () => {
    expect(resultsFocusTarget('results', 3)).toBe('poets');
    expect(resultsFocusTarget('results', 0)).toBe('poems');
    expect(resultsFocusTarget('empty', 0)).toBe('empty');
    expect(resultsFocusTarget('loading', 0)).toBeNull();
    expect(resultsFocusTarget('error', 0)).toBeNull();
  });
});

describe('the server render of a search link', () => {
  const html = renderToStaticMarkup(
    <SearchWithProviders
      locale="ar"
      filterOptions={NO_OPTIONS}
      serverSearch="?q=%D8%AD%D8%A8&utm_source=x"
    />
  );

  it('draws the query in the field and the results spacer, so the page does not jump when results load', () => {
    expect(html).toContain('value="حب"');
    expect(html).toContain('h-home-results');
    expect(html).not.toContain('h-home-idle');
  });
});
