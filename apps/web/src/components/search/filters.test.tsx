import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/page';

import { ExactToggle, Filters, FiltersButton } from './filters';

const EMPTY = { selected: [], options: [], onChange: () => {} };
const ALL = {
  eras: EMPTY,
  meters: EMPTY,
  poemTypes: EMPTY,
  themes: EMPTY,
  rhymes: EMPTY,
  collections: EMPTY,
};

describe('Filters', () => {
  const text = messagesFor('ar').search;
  const labels = (html: string) =>
    [
      ...html.matchAll(/<p id="[^"]*" class="block text-caption text-text-muted">([^<]*)<\/p>/g),
    ].map((match) => match[1]);

  it('offers only the era filter when the search is not for poems', () => {
    expect(labels(renderToStaticMarkup(<Filters filters={ALL} wantPoems={false} />))).toEqual([
      text.erasLabel,
    ]);
  });

  it('offers era, meter, poem type, theme, rhyme, and collection filters for poems, in that order', () => {
    expect(labels(renderToStaticMarkup(<Filters filters={ALL} wantPoems />))).toEqual([
      text.erasLabel,
      text.metersLabel,
      text.poemTypesLabel,
      text.themesLabel,
      text.rhymesLabel,
      text.collectionsLabel,
    ]);
  });
});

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

  it('shows its name as text next to the funnel, so it is not an icon-only button', () => {
    const html = renderToStaticMarkup(<FiltersButton filtersVisible={false} onToggle={() => {}} />);
    expect(html).toMatch(/<\/svg><span>الفلاتر<\/span><svg/);
    expect(html).not.toContain('aria-label');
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
