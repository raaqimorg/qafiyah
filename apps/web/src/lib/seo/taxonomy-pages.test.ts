import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: {} }));

import {
  buildTaxonomyIndexView,
  buildTaxonomyTermView,
  type TaxonomyTermPoems,
} from './taxonomy-pages';

const pageOf = (
  data: TaxonomyTermPoems['page']['data'],
  cursors: { cursor?: string; nextCursor?: string; previousCursor?: string } = {}
): TaxonomyTermPoems['page'] => ({
  data,
  totalCount: data.length,
  pageNumber: 1,
  cursor: cursors.cursor ?? null,
  nextCursor: cursors.nextCursor ?? null,
  previousCursor: cursors.previousCursor ?? null,
});

const poems = [
  {
    title: 'البردة',
    slug: 'p1',
    poet: { name: 'المتنبي', slug: 'mutanabbi' },
    meter: { name: 'الكامل', slug: 'alkamil' },
  },
] as unknown as TaxonomyTermPoems['page']['data'];

describe('buildTaxonomyTermView', () => {
  it('renders the English twin with English text and /en links', () => {
    const { layout, body } = buildTaxonomyTermView(
      'meters',
      {
        term: { name: 'Tawil', slug: 'altaweel', poemCount: 12 },
        cursor: undefined,
        page: pageOf(poems, { nextCursor: 'n' }),
      },
      'en'
    );

    expect(layout.title).toBe('The Tawil meter: its poems and poets | Qafiyah');
    expect(layout.canonical).toBe('/en/meters/altaweel');
    expect(body.heading).toBe('Poems in the Tawil meter (12 poems)');
    expect(body.items[0]?.href).toBe('/en/poems/p1');
    expect(body.pagination.nextUrl).toBe('/en/meters/altaweel?cursor=n');
    expect(body).not.toHaveProperty('crumbItems');
    expect(layout.crumbItems?.map((item) => item.path)).toEqual([
      '/en',
      '/en/meters',
      '/en/meters/altaweel',
    ]);
  });

  it('renders the meters term page strings, with the poet as the card subtitle', () => {
    const { layout, body } = buildTaxonomyTermView(
      'meters',
      {
        term: { name: 'الطويل', slug: 'altaweel', poemCount: 12 },
        cursor: undefined,
        page: pageOf(poems, { nextCursor: 'n' }),
      },
      'ar'
    );

    expect(layout.title).toBe('بحر الطويل: قصائده وشعراؤه | قافية');
    expect(layout.description).toBe(
      'تصفح ١٢ قصيدة على بحر الطويل على قافية، من شعرائه المتنبي، ضمن فهرس قافية الشامل للشعر العربي.'
    );
    expect(layout.canonical).toBe('/meters/altaweel');
    expect((layout.jsonLd[0] as { name: string }).name).toBe('قصائد بحر الطويل');
    expect(body.heading).toBe('قصائد بحر الطويل (١٢ قصيدة)');
    expect(body.items[0]?.subtitle).toBe('المتنبي');
    expect(body.pagination.previousUrl).toBeUndefined();
    expect(body.pagination.nextUrl).toBe('/meters/altaweel?cursor=n');
    expect(layout.nextUrl).toBe('/meters/altaweel?cursor=n');
  });

  it('numbers a later page in its title, canonical, hreflang, and links', () => {
    const { layout } = buildTaxonomyTermView(
      'meters',
      {
        term: { name: 'الطويل', slug: 'altaweel', poemCount: 120 },
        cursor: 'c',
        page: pageOf(poems, { nextCursor: 'n', previousCursor: 'p' }),
        locales: ['en'],
      },
      'ar',
      3
    );

    expect(layout.title).toBe('بحر الطويل: قصائده وشعراؤه، الصفحة ٣ | قافية');
    expect(layout.canonical).toBe('/meters/altaweel?cursor=c');
    expect(layout.alternates.map((alternate) => alternate.href)).toEqual([
      '/meters/altaweel?cursor=c',
      '/en/meters/altaweel?cursor=c',
      '/meters/altaweel?cursor=c',
    ]);
    expect(layout.previousUrl).toBe('/meters/altaweel?cursor=p');
    expect(layout.nextUrl).toBe('/meters/altaweel?cursor=n');
  });

  it('points a page opened by its previous cursor at the URL its next cursor opens', () => {
    const { layout } = buildTaxonomyTermView(
      'meters',
      {
        term: { name: 'الطويل', slug: 'altaweel', poemCount: 120 },
        cursor: 'back',
        page: pageOf(poems, { cursor: 'forward', nextCursor: 'n', previousCursor: 'p' }),
        locales: ['en'],
      },
      'ar',
      3
    );

    expect(layout.canonical).toBe('/meters/altaweel?cursor=forward');
    expect(layout.alternates.map((alternate) => alternate.href)).toEqual([
      '/meters/altaweel?cursor=forward',
      '/en/meters/altaweel?cursor=forward',
      '/meters/altaweel?cursor=forward',
    ]);
  });

  it('renders the rhymes heading without a prefix and uses the meter as the card subtitle', () => {
    const { body, layout } = buildTaxonomyTermView(
      'rhymes',
      {
        term: { name: 'الراء', slug: 'r', poemCount: 5 },
        cursor: 'c',
        page: pageOf(poems, { nextCursor: 'n', previousCursor: 'p' }),
      },
      'ar'
    );

    expect(body.heading).toBe('الراء (٥ قصائد)');
    expect(body.items[0]?.subtitle).toBe('الكامل');
    expect(layout.canonical).toBe('/rhymes/r?cursor=c');
    expect(layout.previousUrl).toBe('/rhymes/r?cursor=p');
    expect(layout.title).toBe('قصائد على روي الراء | قافية');
  });

  it('names the sample poem with its poet as the subject, so the name keeps its form', () => {
    const { layout } = buildTaxonomyTermView(
      'rhymes',
      {
        term: { name: 'الراء', slug: 'r', poemCount: 5 },
        cursor: undefined,
        page: pageOf(poems),
      },
      'ar'
    );

    expect(layout.description).toContain('منها «البردة» نظمها المتنبي');
  });

  it('never surfaces an anonymous poet as a sample poet (regression: the unknown poet has the most poems of any poet)', () => {
    const poemsWithUnknownPoet = [
      {
        title: 'قصيدة أولى',
        slug: 'p1',
        poet: { name: 'غير معروف', slug: 'JJHE', isAnonymous: true },
        meter: {},
      },
      {
        title: 'قصيدة ثانية',
        slug: 'p2',
        poet: { name: 'مجهول (عباسي)', slug: 'EaOH', isAnonymous: true },
        meter: {},
      },
      {
        title: 'قصيدة ثالثة',
        slug: 'p3',
        poet: { name: 'المتنبي', slug: 'mutanabbi', isAnonymous: false },
        meter: {},
      },
    ] as unknown as TaxonomyTermPoems['page']['data'];

    const { layout } = buildTaxonomyTermView(
      'meters',
      {
        term: { name: 'الطويل', slug: 'altaweel', poemCount: 2 },
        cursor: undefined,
        page: pageOf(poemsWithUnknownPoet),
      },
      'ar'
    );

    expect(layout.description).not.toContain('غير معروف');
    expect(layout.description).not.toContain('مجهول');
    expect(layout.description).toContain('المتنبي');
  });

  it.each(['meters', 'rhymes', 'themes', 'collections'] as const)(
    '%s term description clears the 60-char SEO minimum even with the shortest name, a single poem, and no sample poet',
    (section) => {
      const { layout } = buildTaxonomyTermView(
        section,
        {
          term: { name: 'ب', slug: 'x', poemCount: 1 },
          cursor: undefined,
          page: pageOf([]),
        },
        'ar'
      );
      expect(layout.description.length).toBeGreaterThanOrEqual(60);
    }
  );
});

describe('buildTaxonomyIndexView', () => {
  it('shows only the poems count in the meters subtitle', () => {
    const { body } = buildTaxonomyIndexView(
      'meters',
      [{ name: 'الطويل', slug: 'altaweel', poemCount: 12, poetCount: 3 }],
      [],
      'ar'
    );
    expect(body.heading).toBe('جميع البحور (بحر)');
    expect(body.items[0]?.subtitle).toBe('١٢ قصيدة');
    expect(body.emptyVariant).toBe('error');
  });

  it('shows only the poems count in the rhymes subtitle', () => {
    const { body } = buildTaxonomyIndexView(
      'rhymes',
      [{ name: 'الراء', slug: 'r', poemCount: 5, poetCount: 2 }],
      [],
      'ar'
    );
    expect(body.items[0]?.subtitle).toBe('٥ قصائد');
  });

  it('never lists the unknown-meter sentinel among the top meters (regression: it has the most poems of any meter)', () => {
    const { layout } = buildTaxonomyIndexView(
      'meters',
      [
        { name: 'غير معروف', slug: 'ghayrmaruf', poemCount: 199829 },
        { name: 'الطويل', slug: 'altaweel', poemCount: 44303 },
      ],
      [],
      'ar'
    );
    expect(layout.description).not.toContain('غير معروف');
    expect(layout.description).toContain('الطويل');
  });

  it('collections index description clears the 60-char SEO minimum even with a single, short collection', () => {
    const { layout } = buildTaxonomyIndexView(
      'collections',
      [{ name: 'ب', slug: 'x', poemCount: 1 }],
      [],
      'ar'
    );
    expect(layout.description.length).toBeGreaterThanOrEqual(60);
  });
});
