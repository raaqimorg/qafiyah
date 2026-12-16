import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/page';

import { ExactToggle, FilterBadges, Filters, FiltersButton, showsExactToggle } from './filters';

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
    [...html.matchAll(/<p id="[^"]*" class="[^"]*">([^<]*)<\/p>/g)].map((match) => match[1]);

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
    expect(html).toContain('min-h-control-lg');
    expect(html).toContain('aria-expanded:border-text');
    expect(html).not.toContain('h-12');
    expect(html).not.toContain('bg-primary');
  });
});

describe('tool buttons at large text', () => {
  it('lets the filters and exact buttons wrap their label inside the row', () => {
    for (const html of [
      renderToStaticMarkup(<FiltersButton filtersVisible={false} onToggle={() => {}} />),
      renderToStaticMarkup(<ExactToggle enabled onToggle={() => {}} />),
    ]) {
      const classes = (/class="([^"]*)"/.exec(html)?.[1] ?? '').split(' ');
      expect(classes).toEqual(
        expect.arrayContaining(['max-w-full', 'whitespace-normal', 'h-auto', 'min-h-control-lg'])
      );
      expect(classes).not.toContain('whitespace-nowrap');
      expect(classes).not.toContain('h-control-lg');
    }
  });
});

describe('showsExactToggle', () => {
  it('offers exact match once there is a search, filters are open, or it is on, and nothing otherwise', () => {
    const none = { filtersVisible: false, exactEnabled: false, hasCommittedQuery: false };
    expect(showsExactToggle(none)).toBe(false);
    expect(showsExactToggle({ ...none, hasCommittedQuery: true })).toBe(true);
    expect(showsExactToggle({ ...none, filtersVisible: true })).toBe(true);
    expect(showsExactToggle({ ...none, exactEnabled: true })).toBe(true);
  });
});

describe('ExactToggle', () => {
  it('renders as a pressed toggle button at the search row height', () => {
    const html = renderToStaticMarkup(<ExactToggle enabled onToggle={() => {}} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('min-h-control-lg');
    expect(html).not.toContain('h-12');
  });

  it('keeps one name, the visible label, in both states and shows the state with aria-pressed', () => {
    const on = renderToStaticMarkup(<ExactToggle enabled onToggle={() => {}} />);
    const off = renderToStaticMarkup(<ExactToggle enabled={false} onToggle={() => {}} />);
    expect(on).not.toContain('aria-label');
    expect(off).not.toContain('aria-label');
    expect(off).toContain('aria-pressed="false"');
    expect(on).toContain('تطابق حرفي');
  });
});

describe('FilterBadges', () => {
  it('is not a focus target', () => {
    const html = renderToStaticMarkup(
      <FilterBadges
        selection={{
          eras: ['a'],
          meters: [],
          poemTypes: [],
          themes: [],
          rhymes: [],
          collections: [],
        }}
      />
    );
    expect(html).not.toContain('tabindex');
  });

  const selection = {
    eras: ['a'],
    meters: [],
    poemTypes: ['x', 'y'],
    themes: [],
    rhymes: [],
    collections: [],
  };

  it('shows one badge for each filter with a selection, in filter order', () => {
    const html = renderToStaticMarkup(<FilterBadges selection={selection} />);
    expect(html.match(/<span/g)).toHaveLength(2);
  });

  it('shows nothing when no filter has a selection', () => {
    const html = renderToStaticMarkup(
      <FilterBadges selection={{ ...selection, eras: [], poemTypes: [] }} />
    );
    expect(html).not.toContain('<span');
  });
});

describe('filter sources', () => {
  const read = async (name: string) => {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(name, import.meta.url), 'utf8');
  };

  it('defines the filter grid and the filter select once, for the search and poet filters', async () => {
    const poet = await read('../poet/poet-poem-filters.tsx');
    const search = await read('./filters.tsx');
    expect(search.match(/grid-cols-2/g)).toHaveLength(1);
    expect(poet).not.toContain('grid-cols-2');
    expect(poet).not.toContain('showCounts');
  });

  it('leaves type="button" to the Button default', async () => {
    expect(await read('./filters.tsx')).not.toContain('type="button"');
  });

  it('lines the filters panel up with the edges of the search field', () => {
    const html = renderToStaticMarkup(<Filters filters={ALL} wantPoems />);
    const section =
      /<section id="search-filters"[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(section).not.toContain('px-1');
  });

  it('scrolls the filters panel into view when the reader opens it', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(new URL('./search-container.tsx', import.meta.url), 'utf8');
    expect(source).toMatch(
      /querySelector\(['"]#search-filters['"]\)\?\.scrollIntoView\(\{ block: 'nearest' \}\)/
    );
  });
});
