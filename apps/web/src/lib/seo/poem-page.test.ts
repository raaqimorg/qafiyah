import { describe, expect, it } from 'vitest';

import { SITE_URL } from '@/env';

import { buildPoemLayout } from './poem-page';

const basePoem = {
  title: 'البردة',
  keywords: 'مدح',
  verses: [
    ['صَدْرٌ', 'عَجُزٌ'],
    ['صدر ثان', 'عجز ثان'],
  ],
  verseCount: 2,
  poet: { name: 'المتنبي', slug: 'mtnb', hasAvatar: false },
  era: { name: 'العباسي', slug: 'abbasi' },
  meter: { name: 'الطويل', slug: 'altawil' },
  rhyme: { name: 'الراء', slug: 'r' },
  theme: { name: 'المديح', slug: 'almadih' },
  variants: [],
} as unknown as Parameters<typeof buildPoemLayout>[0];

describe('buildPoemLayout', () => {
  it('gives the poem article a publisher with both a url and a logo (regression: url used to be missing)', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article.publisher.url).toBeTruthy();
    expect(article.publisher.logo['@type']).toBe('ImageObject');
  });

  it('keywords are the poem facets, not every word of the poem', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article).toHaveProperty('keywords', 'المديح, الطويل, الراء, العباسي, المتنبي');
  });

  it('puts the poem body in text, one verse per line', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article.text).toBe('صَدْرٌ - عَجُزٌ\nصدر ثان - عجز ثان');
  });

  it('puts each entry on its own line, joining the parts of an entry of one or three parts without empty separators', () => {
    const poem = {
      ...basePoem,
      verses: [['أ', 'ب'], ['ج'], ['د', 'ه', 'و']],
      verseCount: 3,
    };
    const [article] = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]).jsonLd;
    expect(article.text).toBe('أ - ب\nج\nد - ه - و');
  });

  it('takes the opening from the first part of the first entry when that entry is a single line', () => {
    const poem = {
      ...basePoem,
      verses: [['سَطْرٌ'], ['صدر', 'عجز']],
      verseCount: 2,
    };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.description).toContain('مطلعها: سطر.');
  });

  it('gives the article the same human description as the meta tag, not the poem body', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article.description).toBe(layout.description);
    expect(article.description).not.toContain('عَجُزٌ');
  });

  it('drops unknown facets from keywords rather than listing them', () => {
    const poem = {
      ...basePoem,
      theme: { name: 'غير معروف', slug: 'ghayrmaruf' },
    };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article).toHaveProperty('keywords', 'الطويل, الراء, العباسي, المتنبي');
  });

  it('points a variant canonical URL at its primary poem', () => {
    const poem = { ...basePoem, variantOf: { slug: 'PRIM', title: 'الأصل' } };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.canonical).toBe('/poems/PRIM');
  });

  it('gives a variant JSON-LD the same URL as its canonical', () => {
    const poem = { ...basePoem, variantOf: { slug: 'PRIM', title: 'الأصل' } };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article, breadcrumbs] = layout.jsonLd;
    expect(article.url).toBe(`${SITE_URL}/poems/PRIM`);
    expect(breadcrumbs.itemListElement.at(-1)?.item).toBe(`${SITE_URL}/poems/PRIM`);
  });

  it('keeps a primary poem canonical to itself', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.canonical).toBe('/poems/brda');
  });

  it('drops an anonymous poet from keywords', () => {
    const poem = {
      ...basePoem,
      poet: { name: 'مجهول (عباسي)', slug: 'EaOH', hasAvatar: false, isAnonymous: true },
    };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    const [article] = layout.jsonLd;
    expect(article).toHaveProperty('keywords', 'المديح, الطويل, الراء, العباسي');
  });

  it('titles a muallaqa by its traditional name in search while share cards keep the poem title', () => {
    const poem = {
      ...basePoem,
      title: 'قفا نبك من ذكرى حبيب ومنزل',
      poet: { name: 'امرؤ القيس', slug: 'imru' },
    } as Parameters<typeof buildPoemLayout>[0];
    const layout = buildPoemLayout(poem, 'rHUD' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.title).toBe('معلقة امرئ القيس | قافية');
    expect(layout.ogTitle).toBe('قفا نبك من ذكرى حبيب ومنزل - امرؤ القيس | قافية');
    expect(layout.twitterTitle).toBe(layout.ogTitle);
  });

  it("titles an English muallaqa as the Mu'allaqa of its poet while share cards keep the poem title", () => {
    const poem = {
      ...basePoem,
      title: 'Stop, my friends, and let us weep',
      poet: { name: "Imru' al-Qais", slug: 'imru' },
    } as Parameters<typeof buildPoemLayout>[0];
    const layout = buildPoemLayout(poem, 'rHUD' as Parameters<typeof buildPoemLayout>[1], [], 'en');
    expect(layout.title).toBe("Mu'allaqa of Imru' al-Qais | Qafiyah");
    expect(layout.ogTitle).toBe("Stop, my friends, and let us weep - Imru' al-Qais | Qafiyah");
  });

  it('drops the site name before it cuts an English title that does not fit with it', () => {
    const poem = {
      ...basePoem,
      title: 'Prayer and peace upon the chosen one',
      poet: { name: 'Hamdun ibn al-Hajj', slug: 'hmdn' },
    } as Parameters<typeof buildPoemLayout>[0];
    expect(
      buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1], [], 'en').title
    ).toBe('Prayer and peace upon the chosen one - Hamdun ibn al-Hajj');
  });

  it('fits a long English title into 60 characters on a word boundary while share cards keep it whole', () => {
    const poem = {
      ...basePoem,
      title: 'Turn me toward the ruined campsite, where the sweet-smelling trees still grow',
      poet: { name: 'Muhammad ibn Hamza', slug: 'mhmd' },
    } as Parameters<typeof buildPoemLayout>[0];
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1], [], 'en');
    expect(layout.title).toBe('Turn me toward the ruined campsite… - Muhammad ibn Hamza');
    expect(layout.ogTitle).toBe(
      'Turn me toward the ruined campsite, where the sweet-smelling trees still grow - Muhammad ibn Hamza | Qafiyah'
    );
  });

  it('keeps a short English opening and every Arabic opening whole in the title', () => {
    const short = {
      ...basePoem,
      title: 'How long, O branch of the arak tree',
      poet: { name: 'Salim Anhuri', slug: 'slm' },
    } as Parameters<typeof buildPoemLayout>[0];
    expect(
      buildPoemLayout(short, 'brda' as Parameters<typeof buildPoemLayout>[1], [], 'en').title
    ).toBe('How long, O branch of the arak tree - Salim Anhuri | Qafiyah');
    const arabic = {
      ...basePoem,
      title: 'قفا نبك من ذكرى حبيب ومنزل بسقط اللوى بين الدخول فحومل',
    };
    expect(buildPoemLayout(arabic, 'brda' as Parameters<typeof buildPoemLayout>[1]).title).toBe(
      'قفا نبك من ذكرى حبيب ومنزل بسقط اللوى بين الدخول فحومل - المتنبي | قافية'
    );
  });

  it('ends the title with the brand suffix', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.title).toBe('البردة - المتنبي | قافية');
  });

  it('describes the poem with meter, rhyme, verse count, and an opening without diacritics', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.description).toContain('الطويل');
    expect(layout.description).toContain('الراء');
    expect(layout.description).toContain('مطلعها: صدر - عجز.');
  });

  it('names the poet as the subject of نظمها, so a name like أبو الطيب keeps its form', () => {
    const poem = { ...basePoem, poet: { ...basePoem.poet, name: 'أبو الطيب' } };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.description).toContain('قصيدة البردة كاملة، نظمها أبو الطيب،');
  });

  it('leaves an unknown meter out of the description instead of naming it', () => {
    const poem = { ...basePoem, meter: { name: 'غير معروف', slug: 'ghayrmaruf' } };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.description).toContain('بيتان على روي الراء.');
    expect(layout.description).not.toContain('غير معروف');
  });

  it('ends the description with one period when the opening line ends in punctuation', () => {
    const poem = { ...basePoem, verses: [['صدر', 'ولسان حاله يقول:']] };
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.description.endsWith('مطلعها: صدر - ولسان حاله يقول.')).toBe(true);
  });

  it('keeps og and twitter description in sync (regression: they used to drift)', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.twitterDescription).toBe(layout.ogDescription);
    expect(layout.twitterTitle).toBe(layout.ogTitle);
  });

  it("shares the poet's avatar on both cards when the poet has one", () => {
    const poem = {
      ...basePoem,
      poet: { name: 'المتنبي', slug: 'mtnb', hasAvatar: true },
    } as Parameters<typeof buildPoemLayout>[0];
    const layout = buildPoemLayout(poem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.socialImage).toEqual({
      url: 'https://cdn.qafiyah.com/poets/mtnb/avatar.webp',
      alt: 'المتنبي',
      mimeType: 'image/webp',
    });
  });

  it('leaves both cards at the site defaults when the poet has no avatar', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.socialImage).toBeUndefined();
  });

  it('hides the previous and next poems entirely when the poet has only one poem', () => {
    const layout = buildPoemLayout(basePoem, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.previousNextPoems.isEmpty).toBe(true);
  });

  it('drops the straight quote marks of a title from the page title, the heading text and the previous and next titles', () => {
    const quoted = {
      ...basePoem,
      title: '"البردة"',
      previousPoem: { title: '"السابقة"', slug: 'prev1' },
      nextPoem: { title: '"التالية"', slug: 'next1' },
    } as unknown as Parameters<typeof buildPoemLayout>[0];
    const layout = buildPoemLayout(quoted, 'brda' as Parameters<typeof buildPoemLayout>[1]);
    expect(layout.title).toBe('البردة - المتنبي | قافية');
    expect(layout.jsonLd[0].name).toBe('البردة');
    expect(layout.crumbItems.at(-1)?.name).toBe('البردة');
    expect(layout.previousNextPoems.previousTitle).toBe('السابقة');
    expect(layout.previousNextPoems.nextTitle).toBe('التالية');
  });
});
