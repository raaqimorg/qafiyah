import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { PoemCard } from './result-cards';

import type { PoemSearchResult } from '@/lib/api/result-types';

const ITEM = {
  title: 'عنوان',
  slug: 'Abcd',
  snippet: 'قبل <mark>قلب</mark> بعد',
  poet: { name: 'شاعر', slug: 'Wxyz' },
  meter: { name: 'الطويل', slug: 'altawil' },
  era: { name: 'العباسي', slug: 'abbasi' },
} as unknown as PoemSearchResult;

function render(locale: 'ar' | 'en'): string {
  return renderToStaticMarkup(
    <MessagesProvider locale={locale}>
      <PoemCard item={ITEM} number={12} />
    </MessagesProvider>
  );
}

describe('PoemCard', () => {
  it('gives the title and poet links the touch hit area of a text link', () => {
    const links = [...render('ar').matchAll(/<a [^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(links).toHaveLength(2);
    for (const classes of links) expect(classes).toContain('pointer-coarse:before:absolute');
  });

  it('labels an Arabic snippet as Arabic on the English page, so it gets the Arabic verse font', () => {
    expect(render('en')).toMatch(/<div[^>]*lang="ar"[^>]*>[\s\S]*قلب/);
  });

  it('labels no snippet with a language on the Arabic page, where the page language already fits', () => {
    expect(render('ar')).not.toMatch(/<div[^>]*lang="ar"/);
  });

  it('leaves an English snippet unlabelled on the English page', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="en">
        <PoemCard item={{ ...ITEM, snippet: 'a <mark>heart</mark> b' }} number={1} />
      </MessagesProvider>
    );
    expect(html).not.toContain('lang="ar"');
  });

  it('writes the rank in the digits of the page language', () => {
    expect(render('ar')).toContain('#١٢');
    expect(render('en')).toContain('#12');
  });

  it('marks the matched term with a mark element, so forced colors keep it', () => {
    expect(render('ar')).toMatch(/<mark[^>]*>قلب<\/mark>/);
  });
});
