import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';

import { SearchShell } from './search-container';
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
