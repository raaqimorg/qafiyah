import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';

import { resultsFocusTarget, SearchShell, shouldFocusResults } from './search-container';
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

  it('offers no search-by-feeling link, in the island or its placeholder', () => {
    const island = renderToStaticMarkup(
      <SearchWithProviders locale="en" filterOptions={NO_OPTIONS} />
    );
    const shell = renderToStaticMarkup(<SearchShell messages={MESSAGES.en} />);
    for (const html of [island, shell]) expect(html).not.toContain('/feelings');
  });
});

function skeleton(html: string): string {
  return html
    .replaceAll(/<label[^>]*>.*?<\/label>/g, '')
    .replaceAll(/<(\/?)button/g, '<$1div')
    .replaceAll(/<(\w+)([^>]*)>/g, (_, tag: string, attributes: string) => {
      const cls = /class="([^"]*)"/.exec(attributes)?.[1];
      return cls === undefined ? `<${tag}>` : `<${tag} class="${cls}">`;
    })
    .replaceAll(/>[^<]+</g, '><')
    .replaceAll('<div class="flex flex-wrap justify-end gap-1"></div>', '');
}

const BLOCK_START = '<div class="flex w-full flex-col gap-4 md:gap-6"';

function idleBlock(html: string): string {
  const start = html.indexOf(BLOCK_START);
  const end = html.indexOf('<p role="status"');
  return skeleton(html.slice(start, end));
}

function shellBlock(html: string): string {
  return skeleton(html.slice(html.indexOf(BLOCK_START)));
}

describe('SearchShell', () => {
  for (const locale of ['ar', 'en'] as const) {
    it(`has the same tag and class skeleton as the idle island in ${locale}`, () => {
      const island = renderToStaticMarkup(
        <SearchWithProviders locale={locale} filterOptions={NO_OPTIONS} />
      );
      const shell = renderToStaticMarkup(<SearchShell messages={MESSAGES[locale]} />);
      expect(`${idleBlock(island)}</div></section>`).toBe(shellBlock(shell));
    });
  }

  it('renders the same field attributes as the island', () => {
    const shell = renderToStaticMarkup(<SearchShell messages={MESSAGES.en} />);
    expect(shell).toContain('type="search"');
    expect(shell).toContain('inputMode="search"');
    expect(shell).toContain('enterKeyHint="search"');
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

describe('SearchShell tools row', () => {
  it('lets the filters button wrap its label, as the live row does', () => {
    const html = renderToStaticMarkup(<SearchShell messages={MESSAGES.en} />);
    expect(html.match(/min-h-control-lg/g)).toHaveLength(1);
    expect(html.match(/whitespace-normal/g)).toHaveLength(1);
  });

  it('breaks the home title inside a narrow screen', () => {
    const html = renderToStaticMarkup(<SearchShell messages={MESSAGES.en} />);
    expect(html).toMatch(/<p class="[^"]*text-display[^"]*wrap-anywhere/);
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

  it('renders a shared search link with the results spacer and its query, so hydration does not move the field', () => {
    const html = renderToStaticMarkup(<SearchShell messages={MESSAGES.ar} query="ليل" />);
    expect(html).toContain('h-home-results');
    expect(html).not.toContain('h-home-idle');
    expect(html).toContain('value="ليل"');
  });

  it('renders the idle spacer when the link has no query', () => {
    const html = renderToStaticMarkup(<SearchShell messages={MESSAGES.ar} query="" />);
    expect(html).toContain('h-home-idle');
  });

  it('removes the static shell before the first paint of the island', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(new URL('./search-with-providers.tsx', import.meta.url), 'utf8');
    expect(source).toMatch(
      /useLayoutEffect\(\(\) => \{\s*document\.querySelector\('#search-shell'\)\?\.remove\(\);/
    );
  });
});
