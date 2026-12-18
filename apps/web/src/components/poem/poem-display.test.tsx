import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PoemDisplay } from './poem-display';

type Props = Parameters<typeof PoemDisplay>[0];

const facets = {
  title: 'عنوان',
  poet: { name: 'شاعر', slug: 'Abcd', hasAvatar: false },
  era: { name: 'العباسي', slug: 'abbasi' },
  meter: { name: 'الطويل', slug: 'altawil' },
  rhyme: { name: 'ميم', slug: 'meem' },
  theme: { name: 'المديح', slug: 'almadih' },
  verseCount: 1,
  poemPath: '/poems/Abcd',
} as unknown as Omit<Props, 'verses' | 'poemType'>;

type Line = { readonly attributes: string; readonly text: string };

function render(verses: Props['verses'], poemTypeSlug = 'amudi', locale?: Props['locale']) {
  const poemType = { name: 'نوع', slug: poemTypeSlug };
  const html = renderToStaticMarkup(
    <PoemDisplay {...facets} poemType={poemType} verses={verses} locale={locale} />
  );
  const article = html.slice(
    html.indexOf('<article'),
    html.indexOf('</article>') + '</article>'.length
  );
  const column = /<div class="([^"]*text-verse[^"]*)"/.exec(article)?.[1] ?? '';
  const entries: Line[][] = [
    ...article.matchAll(/<div class="[^"]*\btext-(?:center|start)\b[^"]*"[^>]*>(.*?)<\/div>/g),
  ].map((entry) =>
    [...(entry[1] ?? '').matchAll(/<p([^>]*)>(.*?)<\/p>/g)].map((line) => ({
      attributes: line[1] ?? '',
      text: line[2] ?? '',
    }))
  );
  return { html, article, column, entries };
}

describe('PoemDisplay', () => {
  it('drops an unknown meter, rhyme, theme, and era and keeps the verse count', () => {
    const unknown = { name: 'غير معروف', slug: 'ghayrmaruf' };
    const html = renderToStaticMarkup(
      <PoemDisplay
        {...facets}
        meter={unknown}
        rhyme={unknown}
        theme={unknown}
        era={unknown}
        poemType={{ name: 'نوع', slug: 'amudi' }}
        verses={[['أ', 'ب']]}
      />
    );
    expect(html).not.toContain('غير معروف');
    const list = /<dl[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? '';
    expect([...list.matchAll(/<dt /g)]).toHaveLength(1);
  });

  it('links the era to its era page and the rhyme to its rhyme page', () => {
    const { html } = render([['أ', 'ب']]);
    expect(html).toContain('href="/eras/abbasi"');
    expect(html).toContain('href="/rhymes/meem"');
    expect(html).not.toContain('/poets?era=');
  });

  it('names the meter, rhyme, length, and theme for screen readers in a description list', () => {
    const { html } = render([['أ', 'ب']]);
    const list = /<dl[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? '';
    const pairs = [
      ...list.matchAll(/<dt class="sr-only">([^<]*)<\/dt><dd[^>]*>([\s\S]*?)<\/dd>/g),
    ].map((match) => [match[1], match[2]?.split(/<[^>]*>/).join('')]);
    expect(pairs).toEqual([
      ['البحر', 'الطويل'],
      ['القافية', 'قافية ميم'],
      ['الطول', expect.any(String)],
      ['الغرض', 'المديح'],
    ]);
  });

  it('marks each verse line in the language and direction of the page', () => {
    expect(render([['صدر', 'عجز']]).entries[0]?.[0]?.attributes).toContain('lang="ar" dir="rtl"');
    const english = render([['first part', 'second part']], 'amudi', 'en').entries[0];
    expect(english?.[0]?.attributes).toContain('lang="en" dir="ltr"');
  });

  it('sets English verses flush left, the second half one step in, with hanging indents', () => {
    const { article, entries } = render(
      [['first half', 'second half'], ['one line']],
      'amudi',
      'en'
    );
    expect(article).not.toContain('text-center');
    const [first, second] = (entries[0] ?? []).map((line) => line.attributes.split(/[\s"]/));
    expect(first).toEqual(expect.arrayContaining(['-indent-6', 'ps-6']));
    expect(second).toEqual(expect.arrayContaining(['-indent-6', 'ps-12']));
    expect(entries[1]?.[0]?.attributes.split(/[\s"]/)).toEqual(expect.arrayContaining(['ps-6']));
    expect(article).not.toMatch(/text-end/);
  });

  it('renders a two-part verse in the two-part layout, first part right and second part left', () => {
    const { entries } = render([['صدر', 'عجز']]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.map((line) => line.text)).toEqual(['صدر', 'عجز']);
    expect(entries[0]?.[0]?.attributes).toContain('text-start');
    expect(entries[0]?.[1]?.attributes).toContain('text-end');
  });

  it('renders a two-part entry of a nabati poem as a classical verse', () => {
    const { entries } = render([['صدر', 'عجز']], 'nabati');
    expect(entries[0]?.[0]?.attributes).toContain('text-start');
    expect(entries[0]?.[1]?.attributes).toContain('text-end');
  });

  it('centers a two-part entry of a free-verse poem', () => {
    const { entries } = render([['صدر', 'عجز']], 'hurr');
    for (const line of entries[0] ?? []) {
      expect(line.attributes).not.toMatch(/text-start|text-end/);
    }
  });

  it('renders a one-part entry as one centered line with no empty second line', () => {
    const { article, entries } = render([['صدر', 'عجز'], ['سطر وحيد'], ['صدر ثان', 'عجز ثان']]);
    expect(entries.map((entry) => entry.length)).toEqual([2, 1, 2]);
    expect(entries[1]?.[0]?.text).toBe('سطر وحيد');
    expect(entries[1]?.[0]?.attributes).not.toMatch(/text-start|text-end/);
    expect(article).not.toMatch(/<p[^>]*><\/p>/);
  });

  it('never shifts the verses after a lone line', () => {
    const { entries } = render([['أ', 'ب'], ['ج'], ['د', 'ه']]);
    expect(entries.map((entry) => entry.map((line) => line.text))).toEqual([
      ['أ', 'ب'],
      ['ج'],
      ['د', 'ه'],
    ]);
  });

  it('renders a three-part entry as three stacked centered lines', () => {
    const { entries } = render([['أول', 'ثان', 'ثالث']]);
    expect(entries[0]?.map((line) => line.text)).toEqual(['أول', 'ثان', 'ثالث']);
    for (const line of entries[0] ?? []) {
      expect(line.attributes).not.toMatch(/text-start|text-end/);
    }
  });

  it('spaces a free-verse poem line by line rather than verse by verse', () => {
    const { column } = render([['سطر أول'], ['سطر ثان', 'سطر ثالث'], ['سطر رابع']], 'hurr');
    expect(column).toContain('gap-part-gap');
    expect(column).not.toContain('2.5rem');
  });

  it('spaces a poem made only of single lines line by line, whatever its type', () => {
    const { column } = render([['شطر أول'], ['شطر ثان'], ['شطر ثالث']], 'amudi');
    expect(column).toContain('gap-part-gap');
    expect(column).not.toContain('2.5rem');
  });

  it('keeps verse spacing for a poem that holds verses and is not free verse', () => {
    const { column } = render([['صدر', 'عجز'], ['قفل']], 'nabati');
    expect(column).toContain('gap-verse-gap');
  });

  it('starts every poem at the default font size and spacing', () => {
    const { article } = render([['صدر', 'عجز']]);
    expect(article).toContain('--poem-scale:1');
    expect(article).toContain('--poem-spacing:1');
    expect(article).not.toContain('--poem-halves-spacing');
  });

  it('renders the reading tools between the metadata row and the verses', () => {
    const { html } = render([['صدر', 'عجز']]);
    const tools = html.indexOf('aria-label="أدوات القراءة"');
    expect(tools).toBeGreaterThan(html.indexOf('المديح'));
    expect(tools).toBeLessThan(html.indexOf('<article'));
  });

  it('parts the title group from the meta and tools group by more than the gap inside a group', () => {
    const { html } = render([['صدر', 'عجز']]);
    const header = /<header class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(header).toEqual(expect.arrayContaining(['gap-8', 'xxs:gap-10']));
  });

  it('links the meter and the theme to their pages, as it links the era', () => {
    const { html } = render([['صدر', 'عجز']], 'amudi', 'en');
    expect(html).toMatch(/<a href="\/en\/meters\/altawil"[^>]*>الطويل<\/a>/);
    expect(html).toMatch(/<a href="\/en\/themes\/almadih"[^>]*>المديح<\/a>/);
  });

  it('offers the font size, spacing, and diacritics controls', () => {
    const { html } = render([['صدر', 'عجز']]);
    expect(html).toContain('aria-label="تصغير خط القصيدة"');
    expect(html).toContain('aria-label="تكبير خط القصيدة"');
    expect(html).toContain('aria-label="تضييق المسافة بين الأبيات"');
    expect(html).toContain('aria-label="توسيع المسافة بين الأبيات"');
    expect(html).toMatch(
      /<button[^>]*aria-pressed="false"[^>]*aria-label="إخفاء التشكيل"[^>]*><svg/
    );
  });

  it('offers only the four networks in the share dialog', () => {
    const { html } = render([['صدر', 'عجز']]);
    const dialog = /<dialog[\s\S]*<\/dialog>/.exec(html)?.[0] ?? '';
    expect([...dialog.matchAll(/<a [^>]*aria-label="([^"]+)"/g)].map((match) => match[1])).toEqual([
      'مشاركة على تلقرام',
      'مشاركة على واتس',
      'مشاركة على فيسبوك',
      'مشاركة على تويتر',
    ]);
    expect(dialog).not.toContain('aria-label="نسخ"');
  });

  it('lists each network as a row with its name in the share dialog', () => {
    const { html } = render([['صدر', 'عجز']]);
    const dialog = /<dialog[\s\S]*<\/dialog>/.exec(html)?.[0] ?? '';
    const rows = [
      ...dialog.matchAll(
        /<li><a [^>]*>[\s\S]*?<span>([^<]+)<\/span>(?:<span class="whitespace-nowrap">[\s\S]*?<\/svg><\/span>)?<\/a><\/li>/g
      ),
    ];
    expect(rows.map((row) => row[1])).toEqual(['تلقرام', 'واتس', 'فيسبوك', 'تويتر']);
  });

  it('leaves the image option out of the share dialog of the whole poem', () => {
    const { html } = render([['صدر', 'عجز']]);
    const dialog = /<dialog[\s\S]*<\/dialog>/.exec(html)?.[0] ?? '';
    expect(dialog).toContain('aria-label="مشاركة على تلقرام"');
    expect(dialog).not.toContain('aria-label="مشاركة كصورة"');
  });

  it('renders one share dialog and no share button for selected verses before a selection', () => {
    const { html } = render([['صدر', 'عجز']]);
    expect(html.match(/<dialog/g)).toHaveLength(1);
    expect(html).not.toContain('مشاركة الأبيات');
  });

  it('renders the share dialog outside the reading toolbar so arrow keys reach every tool', () => {
    const { html } = render([['صدر', 'عجز']]);
    expect(html.indexOf('<dialog')).toBeGreaterThan(html.indexOf('</header>'));
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-label="فتح نافذة المشاركة"/);
  });

  it('offers a button that copies the whole poem', () => {
    const { html } = render([['صدر', 'عجز']]);
    expect(html).toContain('aria-label="نسخ القصيدة"');
  });

  it('shows the verses with their diacritics when the page loads', () => {
    const { entries } = render([['قِفا نَبْكِ', 'عجز']]);
    expect(entries[0]?.[0]?.text).toBe('قِفا نَبْكِ');
  });

  it('shows the poet byline as a paragraph, not a heading', () => {
    const { html } = render([['صدر', 'عجز']]);
    expect(html).not.toMatch(/<h2[^>]*>\s*<a[^>]*href="\/poets\//);
    expect(html).toMatch(/<p[^>]*text-poem-byline/);
  });

  it('breaks a long unspaced title inside the screen instead of overflowing it', () => {
    const { html } = render([['أ', 'ب']]);
    const h1 = /<h1[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(h1).toEqual(expect.arrayContaining(['wrap-break-word', 'min-w-0']));
    expect(html).toMatch(/<div class="flex max-w-full flex-col gap-2"><h1/);
  });

  it('names the article by the poem title', () => {
    const { html } = render([['صدر', 'عجز']]);
    const id = /<h1 id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<article aria-labelledby="${id}"`);
  });

  it('wraps whole meta cells onto a new line at large text, instead of breaking a word', () => {
    const { html } = render([['أ', 'ب']]);
    const dl = /<dl class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(dl).toEqual(expect.arrayContaining(['flex-wrap', 'gap-x-8']));
    const list = /<dl[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? '';
    const cells = list.match(/<div class="[^"]*">/g) ?? [];
    expect(cells).toHaveLength(4);
    for (const cell of cells) {
      expect(cell).not.toContain('min-w-0');
      expect(cell).toContain('wrap-break-word');
    }
  });

  it('separates the meta cells by space alone, with no divider lines', () => {
    const { html } = render([['أ', 'ب']]);
    const list = /<dl[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? '';
    expect(list).not.toContain('border-s');
    expect(list).not.toContain('border-e');
  });

  it('groups the meta row and the toolbar, with room for the meta links to keep their touch area', () => {
    const { html } = render([['أ', 'ب']]);
    expect(html).toMatch(
      /<div class="flex flex-col items-center gap-3"><dl[\s\S]*?<\/dl><div[^>]*role="toolbar"/
    );
  });
});
