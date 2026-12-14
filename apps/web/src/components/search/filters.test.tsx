import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ExactToggle, FiltersButton } from './filters';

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

  it('matches the 48 px height of the search row as a toggle button', () => {
    const html = renderToStaticMarkup(<FiltersButton filtersVisible={false} onToggle={() => {}} />);
    expect(html).toContain('h-control-lg');
    expect(html).toContain('aria-expanded:border-text');
    expect(html).not.toContain('h-12');
    expect(html).not.toContain('bg-accent');
  });
});

describe('ExactToggle', () => {
  it('renders as a pressed toggle button at the search row height', () => {
    const html = renderToStaticMarkup(<ExactToggle enabled onToggle={() => {}} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('h-control-lg');
    expect(html).not.toContain('h-12');
  });
});
