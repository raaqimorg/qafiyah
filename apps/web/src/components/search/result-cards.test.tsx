import { readFileSync } from 'node:fs';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { textLinkVariants } from '@/components/ui/text-link';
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

  it('draws the poem card as the shared row card, with a press fill', () => {
    const card = /<div class="([^"]*)"/.exec(render('ar'))?.[1] ?? '';
    expect(card.split(' ')).toEqual(
      expect.arrayContaining(['-mx-2', 'px-2', 'active:bg-surface-pressed'])
    );
  });

  it('titles a poem like every other poem list: heading size, regular weight, one line', () => {
    const title = /<a [^>]*class="([^"]*)"[^>]*>عنوان<\/a>/.exec(render('ar'))?.[1] ?? '';
    expect(title).toContain('text-heading');
    expect(title).toContain('truncate-ink');
    expect(title).not.toContain('font-bold');
  });

  it('writes the rank in the digits of the page language', () => {
    expect(render('ar')).toContain('#١٢');
    expect(render('en')).toContain('#12');
  });

  it('hides the printed rank from screen readers, since the list item already gives the position', () => {
    expect(render('en')).toMatch(/<span aria-hidden="true"[^>]*>#12<\/span>/);
  });

  it('marks the matched term with a mark element, so forced colors keep it', () => {
    expect(render('ar')).toMatch(/<mark[^>]*>قلب<\/mark>/);
  });

  it('styles the poet link with the muted tone of the text link', () => {
    const poet = /<a [^>]*class="([^"]*)"[^>]*>شاعر<\/a>/.exec(render('ar'))?.[1] ?? '';
    expect(poet.split(' ')).toEqual(
      expect.arrayContaining(
        textLinkVariants({ variant: 'quiet', tone: 'muted' })
          .split(' ')
          .filter((name) => !name.includes("'"))
      )
    );
    expect(readFileSync(new URL('./result-cards.tsx', import.meta.url), 'utf8')).not.toMatch(
      /'[^']*text-text-muted[^']*hover:text-text/
    );
  });

  it('drops quote marks from the title like the list cards do', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <PoemCard item={{ ...ITEM, title: 'قصيدة "الحب"' }} number={1} />
      </MessagesProvider>
    );
    expect(html).toContain('>قصيدة الحب</a>');
  });
});
