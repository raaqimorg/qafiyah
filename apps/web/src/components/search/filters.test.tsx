import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FiltersButton } from './filters';

describe('FiltersButton', () => {
  it('tells screen readers whether the filters are open', () => {
    const closed = renderToStaticMarkup(
      <FiltersButton filtersVisible={false} onToggle={() => {}} />
    );
    const open = renderToStaticMarkup(<FiltersButton filtersVisible onToggle={() => {}} />);
    expect(closed).toContain('aria-expanded="false"');
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('aria-controls="search-filters"');
  });
});
