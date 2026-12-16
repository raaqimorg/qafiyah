import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LIST_CARD_TITLE_CLASS, ListCard } from './list-card';

describe('ListCard', () => {
  it('wraps a long title to two lines at most and ends it with an ellipsis', () => {
    const html = renderToStaticMarkup(
      <ListCard title="Had Qass of Ukaz lent me his eloquence" subtitle="Ibn Matruh" href="/x" />
    );
    const title = /<span[^>]*>Had Qass/.exec(html)?.[0] ?? '';
    const classes = /class="([^"]*)"/.exec(title)?.[1]?.split(' ') ?? [];
    expect(classes).toContain('line-clamp-ink-2');
    expect(classes).not.toContain('truncate-ink');
  });

  it('reserves two title lines and one subtitle line, so every card has the same height', () => {
    expect(LIST_CARD_TITLE_CLASS.split(' ')).toContain('min-h-[2lh]');
    const html = renderToStaticMarkup(<ListCard title="t" href="/x" headingTag="none" />);
    expect(html).toMatch(/<div class="[^"]*\bmin-h-lh\b[^"]*"><\/div><\/a>$/);
    expect(html).not.toContain('subgrid');
  });

  it('keeps a long poet name on one line', () => {
    const html = renderToStaticMarkup(
      <ListCard title="t" subtitle="Abd al-Samad ibn al-Muaddhal" href="/x" />
    );
    const subtitle = /<p[^>]*>Abd al-Samad/.exec(html)?.[0] ?? '';
    expect(subtitle).toContain('truncate-ink');
    expect(subtitle).not.toContain('line-clamp');
  });

  it('renders the exported title class on the title', () => {
    const html = renderToStaticMarkup(<ListCard title="T" subtitle="S" href="/x" />);
    expect(html).toContain(`class="${LIST_CARD_TITLE_CLASS}"`);
  });

  it('marks the language of the title and the subtitle when they differ from the page', () => {
    const html = renderToStaticMarkup(
      <ListCard title="كلمة" subtitle="word" href="/x" titleLang="ar" subtitleLang="en" />
    );
    expect(html).toMatch(/<span lang="ar"[^>]*>كلمة<\/span>/);
    expect(html).toMatch(/<p lang="en"[^>]*>word<\/p>/);
  });

  it('marks the Arabic letters inside an English title as Arabic', () => {
    const html = renderToStaticMarkup(<ListCard title="Alif (ا)" subtitle="S" href="/x" />);
    expect(html).toContain('Alif (<span lang="ar">ا</span>)');
  });

  it('leaves the title alone when the caller names its language', () => {
    const html = renderToStaticMarkup(
      <ListCard title="Alif (ا)" subtitle="S" href="/x" titleLang="en" />
    );
    expect(html).not.toContain('<span lang="ar">');
  });

  it('passes rel to the link', () => {
    const html = renderToStaticMarkup(<ListCard title="T" subtitle="S" href="/x" rel="nofollow" />);
    expect(html).toContain('rel="nofollow"');
  });

  it('renders no heading for headingTag none and no subtitle row when it has no subtitle', () => {
    const html = renderToStaticMarkup(<ListCard title="T" href="/x" headingTag="none" />);
    expect(html).not.toMatch(/<h[1-6]/);
    expect(html).not.toContain('<p');
    expect(html).toContain('>T</span>');
  });

  it('fills the card with the pressed surface while pressed', () => {
    const html = renderToStaticMarkup(<ListCard title="T" subtitle="S" href="/x" />);
    expect(html).toContain('active:bg-surface-pressed');
    expect(html).toMatch(/class="[^"]*(?<![:\w-])-mx-2\b/);
  });

  it('bounds the era badge to half the row, so a long era wraps and keeps room for the subtitle', () => {
    const html = renderToStaticMarkup(<ListCard title="T" subtitle="S" era="E" href="/x" />);
    expect(html).toMatch(
      /<span class="[^"]*\bmax-w-1\/2\b[^"]*"><span class="[^"]*">E<\/span><\/span>/
    );
  });

  it('darkens the subtitle while the card is pressed, so it keeps 4.5:1 on the pressed fill', () => {
    const html = renderToStaticMarkup(<ListCard title="t" subtitle="s" href="/x" />);
    expect(html).toContain('group-active:text-text-muted');
  });
});
