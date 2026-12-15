import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { SearchSection } from './sections';

import type { PoemSearchResult } from '@/lib/api/result-types';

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
        items={[ITEM]}
        resultText="١ نتيجة"
        isFetchingMore={false}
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
    expect(button?.[2]).not.toContain('<span');
  });

  it('sets the heading and the count in type tokens', () => {
    const html = render();
    expect(html).toMatch(/<h2 [^>]*class="[^"]*text-caption text-text-muted/);
    expect(html).toMatch(/<p [^>]*class="[^"]*text-xxs[^"]*md:text-micro/);
  });

  it('hides the scrollbar of the horizontal row with the scrollbar-none utility only', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SearchSection
          title="شعراء"
          items={[ITEM]}
          resultText="١ نتيجة"
          isFetchingMore={false}
          layout="horizontal"
          loadMoreRef={() => {}}
        />
      </MessagesProvider>
    );
    expect(html).toContain('scrollbar-none');
    expect(html).not.toContain('search-results-scroll');
  });
});
