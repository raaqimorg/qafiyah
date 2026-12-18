import { readFileSync } from 'node:fs';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { textLinkVariants } from '@/components/ui/text-link';
import { MessagesProvider } from '@/lib/i18n/messages-context';

import { PoemCard, PoetCard } from './result-cards';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/schema-types';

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
      <PoemCard result={ITEM} position={12} />
    </MessagesProvider>
  );
}

const UNKNOWN = { name: 'غير معروف', slug: 'ghayrmaruf' };

describe('PoemCard', () => {
  it('shows no badge for an unknown meter or era', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <PoemCard result={{ ...ITEM, meter: UNKNOWN, era: UNKNOWN }} position={1} />
      </MessagesProvider>
    );
    expect(html).not.toContain('غير معروف');
    expect(html).toContain('عنوان');
  });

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
        <PoemCard result={{ ...ITEM, snippet: 'a <mark>heart</mark> b' }} position={1} />
      </MessagesProvider>
    );
    expect(html).not.toContain('lang="ar"');
  });

  it('draws the poem card as the shared row card, with a press fill', () => {
    const card = /<div class="([^"]*)"/.exec(render('ar'))?.[1] ?? '';
    expect(card.split(' ')).toEqual(
      expect.arrayContaining(['-mx-2', 'px-2', 'active:bg-surface-pressed'])
    );
    expect(card.split(' ')).not.toContain('focus-ring');
  });

  it('leads with the matched verse: heading size in the text color, over a smaller title', () => {
    const html = render('ar');
    const snippet = /<div[^>]*class="([^"]*font-poem[^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(snippet).toEqual(expect.arrayContaining(['text-heading', 'text-text']));
    expect(snippet).not.toContain('text-text-muted');
    const title = /<a [^>]*class="([^"]*)"[^>]*>عنوان<\/a>/.exec(html)?.[1]?.split(' ') ?? [];
    expect(title).toEqual(expect.arrayContaining(['text-body', 'md:text-subheading']));
    expect(title).not.toContain('text-heading');
  });

  it('titles a poem in the regular weight, two lines at most', () => {
    const title = /<a [^>]*class="([^"]*)"[^>]*>عنوان<\/a>/.exec(render('ar'))?.[1] ?? '';
    expect(title.split(' ')).toContain('line-clamp-ink-2');
    expect(title).not.toContain('font-bold');
  });

  it('lets a one-line search title take one line, without the reserved second line of other lists', () => {
    const title = /<a [^>]*class="([^"]*)"[^>]*>عنوان<\/a>/.exec(render('ar'))?.[1] ?? '';
    expect(title.split(' ')).not.toContain('min-h-[2lh]');
    expect(title.split(' ')).toContain('min-h-0');
  });

  it('sets the poet name close under the title, its touch area reaching up only to the title', () => {
    const html = render('ar');
    expect(html).toMatch(/class="[^"]*\bgap-1\.5 rtl:gap-0\.5"><a /);
    expect(html).not.toContain('pointer-coarse:gap-3.5');
    const poet = /<a href="[^"]*\/poets\/[^"]*" class="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(poet).toContain('pointer-coarse:before:-top-1.5');
    expect(poet).toContain('rtl:pointer-coarse:before:-top-0.5');
    expect(poet).toContain('pointer-coarse:before:-bottom-4');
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
        <PoemCard result={{ ...ITEM, title: 'قصيدة "الحب"' }} position={1} />
      </MessagesProvider>
    );
    expect(html).toContain('>قصيدة الحب</a>');
  });
});

describe('long values in a card', () => {
  const long = 'ط'.repeat(60);

  it('lets the snippet break a word longer than the card', () => {
    expect(render('ar')).toMatch(/class="[^"]*font-poem[^"]*wrap-anywhere/);
  });

  it('wraps the badge row and lets one badge break inside the card', () => {
    const html = render('ar');
    expect(html).toContain('flex flex-wrap items-center justify-start gap-1 rtl:justify-end');
    expect(html).toMatch(/<span class="[^"]*max-w-full[^"]*wrap-anywhere[^"]*">الطويل<\/span>/);
  });

  it('keeps a poet name on one line, so every poet card is one row tall', () => {
    const poet = { name: long, slug: 'Xgbx', era: { name: 'العباسي', slug: 'abbasi' } };
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <PoetCard result={poet as unknown as PoetSearchResult} />
      </MessagesProvider>
    );
    expect(html).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*">ط+<\/span>/);
    expect(html).not.toMatch(/wrap-anywhere[^"]*">ط+/);
  });

  it('shows no era badge for a poet of an unknown era', () => {
    const poet = { name: 'شاعر', slug: 'Xgbx', era: UNKNOWN };
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <PoetCard result={poet as unknown as PoetSearchResult} />
      </MessagesProvider>
    );
    expect(html).not.toContain('غير معروف');
  });

  it('darkens the result number while the card is pressed, so it keeps 4.5:1 on the pressed fill', () => {
    const number =
      /<span aria-hidden="true" class="([^"]*)">#/.exec(render('ar'))?.[1]?.split(' ') ?? [];
    expect(number).toContain('group-active:text-text-muted');
  });
});
