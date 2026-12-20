import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { derivePagination } from '@/lib/lists/pagination';

import { CARD_LIST_CLASS } from './card-list';
import { Pagination, PreviousNext } from './previous-next';

type Side = Parameters<typeof PreviousNext>[0]['previous'];

function render(previous: Side, next: Side): string {
  return renderToStaticMarkup(<PreviousNext label="التنقل" previous={previous} next={next} />);
}

const PAGE_PREV = { href: '/meters/altawil?cursor=p', label: 'السابق' };
const PAGE_NEXT = { href: '/meters/altawil?cursor=n', label: 'التالي' };

function tag(html: string, rel: string): string {
  return html.match(new RegExp(`<a[^>]*rel="${rel}"[^>]*>`))?.[0] ?? '';
}

describe('PreviousNext', () => {
  it('spaces the two sides with the column gap of the two-column card list', () => {
    const html = renderToStaticMarkup(
      <PreviousNext
        label="l"
        previous={{ href: '/a', label: 'p', title: 'a' }}
        next={{ href: '/b', label: 'n', title: 'b' }}
      />
    );
    const nav = /<nav[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(nav).toContain('gap-x-columns');
    expect(CARD_LIST_CLASS.split(' ')).toContain('gap-x-columns');
  });

  it('renders nothing when neither side links anywhere', () => {
    expect(render({ ...PAGE_PREV, href: undefined }, { ...PAGE_NEXT, href: undefined })).toBe('');
  });

  it('puts the previous link first in the DOM, with no reversed row', () => {
    const html = render(PAGE_PREV, PAGE_NEXT);
    expect(html.indexOf('rel="prev"')).toBeLessThan(html.indexOf('rel="next"'));
    expect(html).not.toContain('flex-row-reverse');
    expect(html).toContain('<nav aria-label="التنقل"');
  });

  it('outlines a live link with the strong border, like an outline button', () => {
    const link = tag(render(PAGE_PREV, PAGE_NEXT), 'next');
    expect(link).toContain('border-border-strong');
    expect(link).not.toMatch(/border-border(?!-)/);
  });

  it('disables a side with no link', () => {
    const html = render({ ...PAGE_PREV, href: undefined }, PAGE_NEXT);
    expect(html).toMatch(
      /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none[^"]*">السابق<\/span>/
    );
    expect(html).not.toContain('rel="prev"');
  });

  it('draws the disabled side as plain text, with no link', () => {
    const html = render({ ...PAGE_PREV, href: undefined }, PAGE_NEXT);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain('role="link"');
  });

  it('hides the disabled side from assistive technology and marks it disabled for contrast checkers', () => {
    const html = render({ ...PAGE_PREV, href: undefined }, PAGE_NEXT);
    expect(html).toMatch(
      /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none/
    );
  });

  it('dims the disabled side with the one disabled rule, with no cursor override', () => {
    const html = render({ ...PAGE_PREV, href: undefined }, PAGE_NEXT);
    const disabled =
      html.match(
        /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none[^"]*">/
      )?.[0] ?? '';
    expect(disabled).toContain('opacity-50');
    expect(disabled).toContain('pointer-events-none');
    expect(disabled).not.toContain('cursor-not-allowed');
  });

  it('lets titled links fill half the row and keeps each title on one line', () => {
    const html = render(
      { href: '/poems/aaaa', label: 'السابقة', title: 'أقول للائمي سفها على ما' },
      { href: '/poems/bbbb', label: 'التالية', title: 'بدأت بالفضل في شعر ضرائبه' }
    );
    for (const rel of ['next', 'prev']) expect(tag(html, rel)).toContain('flex-1');
    expect(html.match(/class="[^"]*\btruncate-ink\b[^"]*"/g)?.length).toBe(2);
  });

  it('runs titled boxes to the edges of the card dividers below them', () => {
    const html = render(
      { href: '/poems/aaaa', label: 'السابقة', title: 'أقول' },
      { href: '/poems/bbbb', label: 'التالية', title: 'بدأت' }
    );
    for (const rel of ['next', 'prev']) expect(tag(html, rel).split(' ')).toContain('-mx-2');
  });

  it('keeps stacked titled links from wrapping into a second column wider than the row', () => {
    const html = render(
      { href: '/poems/aaaa', label: 'السابقة', title: 'أقول' },
      { href: '/poems/bbbb', label: 'التالية', title: 'بدأت' }
    );
    const nav = /<nav[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(nav).toContain('flex-nowrap');
    expect(nav).not.toContain('flex-wrap');
  });

  it('stacks titled links below the small breakpoint so each title gets the full width', () => {
    const html = render(
      { href: '/poems/aaaa', label: 'السابقة', title: 'أقول' },
      { href: '/poems/bbbb', label: 'التالية', title: 'بدأت' }
    );
    const nav = html.match(/<nav[^>]*>/)?.[0] ?? '';
    expect(nav).toContain('flex-col');
    expect(nav).toContain('sm:flex-row');
    for (const rel of ['next', 'prev']) {
      expect(tag(html, rel)).toContain('sm:flex-1');
      expect(tag(html, rel)).not.toMatch(/(^|[\s"])flex-1/);
    }
  });

  it('keeps untitled page links in one row at their own width', () => {
    const nav = render(PAGE_PREV, PAGE_NEXT).match(/<nav[^>]*>/)?.[0] ?? '';
    expect(nav).not.toContain('flex-col');
  });

  it('lets untitled page links wrap to a second row when the row is too narrow at large text', () => {
    const nav = render(PAGE_PREV, PAGE_NEXT).match(/<nav[^>]*class="([^"]*)"/)?.[1] ?? '';
    expect(nav.split(' ')).toContain('flex-wrap');
  });

  it('keeps untitled page links at their own width', () => {
    expect(tag(render(PAGE_PREV, PAGE_NEXT), 'next')).not.toContain('flex-1');
  });

  it('shows the empty title of a disabled titled side', () => {
    const html = render(
      { href: undefined, label: 'السابقة', emptyTitle: 'لا قصيدة قبلها' },
      { href: '/poems/bbbb', label: 'التالية', title: 'بدأت' }
    );
    expect(html).toContain('لا قصيدة قبلها');
  });
});

const pageUrl = (cursor: string | undefined) =>
  cursor === undefined ? '/meters/altawil' : `/meters/altawil?cursor=${cursor}`;

function renderPages(
  nextCursor: string | null,
  previousCursor: string | null,
  pageNumber = previousCursor === null ? 1 : 3,
  locale: 'ar' | 'en' = 'ar'
): string {
  const page = { data: Array.from({ length: 30 }), totalCount: 3600, nextCursor, previousCursor };
  return renderToStaticMarkup(
    <Pagination {...derivePagination(page, pageNumber, pageUrl)} locale={locale} />
  );
}

describe('Pagination', () => {
  it('renders nothing when the list fits on one page', () => {
    expect(renderPages(null, null)).toBe('');
  });

  it('links to the next page and disables the previous one on the first page', () => {
    const html = renderPages('n', null);
    expect(html).toContain('<a href="/meters/altawil?cursor=n" rel="next"');
    expect(html).toMatch(
      /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none[^"]*">السابق<\/span>/
    );
    expect(html).not.toContain('rel="prev"');
  });

  it('shows the current page out of the page count, marked as the current page', () => {
    expect(renderPages('n', 'p', 3)).toMatch(/<span aria-current="page"[^>]*>٣ من ١٢٠<\/span>/);
    expect(renderPages('n', 'p', 3)).not.toMatch(/aria-current="page" class="[^"]*border/);
    expect(renderPages('n', 'p', 3, 'en')).toMatch(
      /<span aria-current="page"[^>]*>3 of 120<\/span>/
    );
  });

  it('links both ways from a middle page', () => {
    const html = renderPages('n', 'p');
    expect(html).toContain('rel="next"');
    expect(html).toContain('<a href="/meters/altawil?cursor=p" rel="prev"');
  });

  it('links back from page 2 to the bare first page', () => {
    expect(renderPages('n', 'p', 2)).toContain('<a href="/meters/altawil" rel="prev"');
  });

  it('disables the next link on the last page', () => {
    const html = renderPages(null, 'p');
    expect(html).toMatch(
      /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none[^"]*">التالي<\/span>/
    );
    expect(html).not.toContain('rel="next"');
  });
});

describe('PreviousNext boxes', () => {
  it('draws the link and the disabled side with the same boxed card border', () => {
    const html = render({ ...PAGE_PREV, href: undefined, emptyTitle: 'x' }, PAGE_NEXT);
    const disabled =
      html.match(
        /<span aria-hidden="true" aria-disabled="true" class="[^"]*pointer-events-none[^"]*">/
      )?.[0] ?? '';
    for (const box of [tag(html, 'next'), disabled]) {
      const classes = box.match(/class="([^"]*)"/)?.[1]?.split(' ') ?? [];
      expect(classes).toContain('border-border-strong');
      expect(classes).not.toContain('border-border');
    }
  });
});
