import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { NoResultsState } from './search-states';

describe('NoResultsState', () => {
  it('announces the empty result to screen readers', () => {
    const html = renderToStaticMarkup(<NoResultsState noResultsText="لا نتائج" />);
    expect(html).toMatch(/role="status"[^>]*>[\s\S]*لا نتائج/);
  });
});
