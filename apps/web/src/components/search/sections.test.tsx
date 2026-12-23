import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { SearchSection } from './sections';

import type { PoemSearchResult } from '@/lib/api/schema-types';

const ITEM = {
  type: 'poem',
  title: 'عنوان',
  slug: 'Abcd',
  relevance: 1,
  snippet: 'قبل بعد',
  poet: { name: 'شاعر', slug: 'Wxyz' },
  meter: { name: 'الطويل', slug: 'altawil' },
  era: { name: 'العباسي', slug: 'abbasi' },
} as unknown as PoemSearchResult;

function render(): string {
  return renderToStaticMarkup(
    <MessagesProvider locale="ar">
      <SearchSection
        title="قصائد"
        results={[ITEM]}
        resultText="١ نتيجة"
        isFetchingNextPage={false}
        layout="vertical"
        hasNextPage
        onLoadMore={() => {}}
      />
    </MessagesProvider>
  );
}

describe('SearchSection', () => {
  it('draws the load more control as one outline button with no inner fake button', () => {
    const html = render();
    const button = /<button [^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/button>/.exec(html);
    expect(button?.[1]).toContain('border-border');
    expect(button?.[1]).toContain('h-control-md');
    expect(button?.[1]).not.toContain('h-auto');
    expect(button?.[2]).not.toContain('<span class');
  });

  it('keeps the load more label in its own element, so a translated page can still add the spinner', () => {
    const button = /<button [^>]*>([\s\S]*?)<\/button>/.exec(render());
    expect(button?.[1]).toMatch(/^<span>[^<]+<\/span>$/);
  });

  it('sets the heading and the count in type tokens', () => {
    const html = render();
    expect(html).toMatch(/<h2 [^>]*class="[^"]*text-caption text-text-muted/);
    expect(html).toMatch(/<p [^>]*class="[^"]*text-xxs[^"]*md:text-micro/);
  });

  it('shows a thin scrollbar on the horizontal row, so people see that it scrolls', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SearchSection
          title="شعراء"
          results={[ITEM]}
          resultText="١ نتيجة"
          isFetchingNextPage={false}
          layout="horizontal"
          loadMoreRef={() => {}}
        />
      </MessagesProvider>
    );
    const row = /<div class="([^"]*overflow-x-auto[^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(row).toContain('scrollbar-thin');
    expect(row).not.toContain('scrollbar-none');
  });

  it('gives a poet card the width its full name needs, since the row scrolls', () => {
    const poet = { ...ITEM, type: 'poet', name: 'شاعر' } as unknown as PoemSearchResult;
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SearchSection
          title="شعراء"
          results={[poet]}
          resultText="١ نتيجة"
          isFetchingNextPage={false}
          layout="horizontal"
          loadMoreRef={() => {}}
        />
      </MessagesProvider>
    );
    expect(html).toContain('role="listitem"');
    expect(html).not.toMatch(/role="listitem"[^>]*max-w-|max-w-[^"]*"[^>]*role="listitem"/);
  });

  it('lists the poem results as one ordered list with one item for each card', () => {
    const html = render();
    expect(html).toMatch(/<ol[ >][\s\S]*<li>[\s\S]*<\/li><\/ol>/);
    expect(html.match(/<li[ >]/g)).toHaveLength(1);
    expect(html.indexOf('<button')).toBeGreaterThan(html.indexOf('</ol>'));
  });

  it('lists the poet results as one list laid out in two rows, so each row keeps one gap between cards', () => {
    const poet = { ...ITEM, type: 'poet', name: 'شاعر' } as unknown as PoemSearchResult;
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SearchSection
          title="شعراء"
          results={[poet, poet, poet]}
          resultText="٣ نتائج"
          isFetchingNextPage={false}
          layout="horizontal"
          loadMoreRef={() => {}}
        />
      </MessagesProvider>
    );
    expect(html.match(/role="list"/g)).toHaveLength(1);
    expect(html.match(/role="listitem"/g)).toHaveLength(3);
    const rows = [...html.matchAll(/<div class="flex gap-3">/g)];
    expect(rows).toHaveLength(2);
    expect(html).not.toContain('grid-flow-col');
  });

  it('keeps the load more button mounted and aria-disabled while it fetches, so focus stays on it', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SearchSection
          title="قصائد"
          results={[ITEM]}
          resultText="١ نتيجة"
          isFetchingNextPage
          layout="vertical"
          hasNextPage
          onLoadMore={() => {}}
        />
      </MessagesProvider>
    );
    const button = /<button [^>]*>/.exec(html)?.[0] ?? '';
    expect(button).toContain('aria-disabled="true"');
    expect(button).not.toMatch(/ disabled[=> ]/);
    expect(html).toContain('animate-spin');
  });

  it('does not mark the idle load more button aria-disabled', () => {
    expect(/<button [^>]*>/.exec(render())?.[0]).not.toContain('aria-disabled="true"');
  });

  it('is not a focus target apart from its heading', () => {
    expect(render().match(/tabindex="-1"/g)).toHaveLength(1);
  });

  it('moves focus to the first new result after load more, so the reader continues from there', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(new URL('./sections.tsx', import.meta.url), 'utf8');
    expect(source).toMatch(/firstNewIndex\.current = results\.length/);
    expect(source).toMatch(
      /listRef\.current\?\.children\[index\]\?\.querySelector<HTMLElement>\('a'\)\?\.focus\(\)/
    );
  });

  it('scrolls a poet card the keyboard focuses fully into its row', () => {
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(new URL('./sections.tsx', import.meta.url), 'utf8');
    expect(source).toMatch(
      /onFocus=\{\(event\) =>\s*event\.target\.scrollIntoView\(\{ block: 'nearest', inline: 'nearest' \}\)/
    );
  });
});
