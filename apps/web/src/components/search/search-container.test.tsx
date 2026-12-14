import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SearchWithProviders } from './search-with-providers';

describe('SearchContainer', () => {
  it('marks the search field and its tools as a named search landmark', () => {
    const html = renderToStaticMarkup(<SearchWithProviders locale="en" />);
    expect(html).toMatch(/<div[^>]*role="search"[^>]*aria-label="Search"/);
  });
});
