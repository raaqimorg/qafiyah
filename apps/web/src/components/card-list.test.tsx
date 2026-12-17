import { readFileSync } from 'node:fs';

import { BookOpen } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CARD_LIST_CLASS, CardList, CardListSection } from './card-list';

describe('CardList', () => {
  it('shows the empty text as a state message outside the columns', () => {
    const html = renderToStaticMarkup(<CardList items={[]} emptyText="No poets" />);
    expect(html).toContain('No poets');
    expect(html).not.toContain('columns-1');
    expect(html).toContain('rounded-lg border');
  });

  it('renders the cards in the shared grid', () => {
    const html = renderToStaticMarkup(
      <CardList items={[{ title: 'a', subtitle: 'b', href: '/a' }]} emptyText="No poets" />
    );
    expect(html).toContain('sm:grid-cols-2');
    expect(html).not.toContain('No poets');
  });

  it('is a list of cards, one item for each link', () => {
    const html = renderToStaticMarkup(
      <CardList
        items={[
          { title: 'a', subtitle: 'b', href: '/a' },
          { title: 'c', subtitle: 'd', href: '/c' },
        ]}
        emptyText="x"
      />
    );
    expect(html).toMatch(/^<ul /);
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toMatch(/<li><a [^>]*href="\/a"/);
  });

  it('passes its own icon to the empty state', () => {
    const html = renderToStaticMarkup(<CardList items={[]} emptyText="x" emptyIcon={BookOpen} />);
    expect(html).toContain('lucide-book-open');
    expect(html).not.toContain('lucide-search');
  });

  it('lays the cards in a grid of at most two columns, so each row lines up', () => {
    expect(CARD_LIST_CLASS).toContain('grid');
    expect(CARD_LIST_CLASS).toContain('sm:grid-cols-2');
    expect(CARD_LIST_CLASS).not.toMatch(/columns-|grid-cols-3/);
  });

  it('dims a busy list through its aria-busy state, the one place busy is set', () => {
    const html = renderToStaticMarkup(
      <CardList items={[{ title: 'a', subtitle: 'b', href: '/a' }]} emptyText="x" isBusy />
    );
    expect(html).toMatch(/aria-busy="true"/);
    expect(html).toContain('aria-busy:opacity-60');
    expect(CARD_LIST_CLASS).toContain('aria-busy:opacity-60');
  });

  it('marks a busy empty state as busy too', () => {
    const html = renderToStaticMarkup(<CardList items={[]} emptyText="x" isBusy />);
    expect(html).toMatch(/aria-busy="true"/);
  });
});

const ITEM = { title: 'قفا نبك', subtitle: '٩٤ بيتا', href: '/poems/pxyk' };

describe('CardListSection', () => {
  it('heads the section with a small muted label, so it never reads as a poem title', () => {
    const html = renderToStaticMarkup(
      <CardListSection heading="روايات أخرى" items={[{ title: 't', subtitle: 's', href: '/t' }]} />
    );
    expect(html).toMatch(/<h2 class="text-caption text-text-muted">روايات أخرى<\/h2>/);
  });

  it('heads the section with an h2 and each poem with an h3', () => {
    const html = renderToStaticMarkup(<CardListSection heading="روايات أخرى" items={[ITEM]} />);
    expect(html).toMatch(/<h2[^>]*>روايات أخرى<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>/);
    expect(html).not.toMatch(/<h4[^>]*>/);
    expect(html).toContain('href="/poems/pxyk"');
  });

  it('lays the poems out in the shared two-column grid', () => {
    const html = renderToStaticMarkup(<CardListSection heading="قصائد" items={[ITEM]} />);
    expect(html).toMatch(/class="[^"]*grid-cols-1[^"]*sm:grid-cols-2/);
  });

  it('shows the era badge of a poem', () => {
    const html = renderToStaticMarkup(
      <CardListSection heading="قصائد" items={[{ ...ITEM, era: 'جاهلي' }]} />
    );
    expect(html).toContain('جاهلي');
  });

  it('keeps a collapsed section closed behind its heading until the reader opens it', () => {
    const html = renderToStaticMarkup(
      <CardListSection heading="روايات أخرى" items={[ITEM]} collapsed />
    );
    expect(html).toMatch(/^<details class="group[^"]*">/);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toMatch(/<summary[^>]*><h2[^>]*>روايات أخرى<\/h2>/);
    expect(html).toContain('group-open:rotate-180');
    expect(html).toContain('href="/poems/pxyk"');
  });

  it('leaves a section open when it is not collapsed', () => {
    const html = renderToStaticMarkup(<CardListSection heading="قصائد" items={[ITEM]} />);
    expect(html).not.toContain('<details');
  });

  it('renders nothing for an empty list with no empty text', () => {
    expect(renderToStaticMarkup(<CardListSection heading="روايات أخرى" items={[]} />)).toBe('');
  });

  it('shows the shared empty state when an empty list has empty text', () => {
    const html = renderToStaticMarkup(
      <CardListSection heading="قصائد" items={[]} emptyText="لا قصائد مشابهة" />
    );
    expect(html).toContain('لا قصائد مشابهة');
    expect(html).toContain('<h2');
  });
});

describe('CardList as a scroll target', () => {
  it('takes an id and focus from script, with room above it when scrolled to', () => {
    const html = renderToStaticMarkup(
      <CardList id="poet-poems" items={[{ title: 't', subtitle: 's', href: '/p' }]} emptyText="" />
    );
    const ul = /<ul([^>]*)>/.exec(html)?.[1] ?? '';
    expect(ul).toContain('id="poet-poems"');
    expect(ul).toContain('tabindex="-1"');
    expect(ul).toMatch(/class="[^"]*\bscroll-mt-6\b[^"]*\bfocus:outline-none\b/);
  });

  it('keeps the id on the empty state, so a page change can still land there', () => {
    const html = renderToStaticMarkup(<CardList id="poet-poems" items={[]} emptyText="none" />);
    expect(html).toMatch(/<div[^>]*id="poet-poems"[^>]*tabindex="-1"/);
  });

  it('lands the poet list on its start after a page change instead of the page top', () => {
    const source = readFileSync(new URL('./poet/poet-poems.tsx', import.meta.url), 'utf8');
    expect(source).not.toContain('moveToPageTop');
    expect(source).toMatch(/scrollToList\(/);
  });
});
