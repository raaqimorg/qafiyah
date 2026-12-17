import { describe, expect, it } from 'vitest';

import { SITE_URL } from '@/env';
import { LETTER_NAMES } from '@/lib/i18n/messages/letter-names';
import { SITE_NAME_AR } from '@/lib/seo/site';

import {
  buildWordEndingSeo,
  buildWordEndingsIndexSeo,
  wordEndingHeading,
  wordEndingLabel,
} from './word-endings-page';

type Ending = Parameters<typeof buildWordEndingSeo>[0]['wordEnding'];
type Word = Parameters<typeof buildWordEndingSeo>[0]['words'][number];

const item = (ending: string, slug: string, wordCount: number) => ({ ending, slug, wordCount });

const yara: Ending = {
  ...item('يارة', 'AbCd', 66),
  shorter: [item('ة', 'aaaa', 90000), item('رة', 'bbbb', 4000), item('ارة', 'cccc', 900)],
  longer: [item('ميارة', 'dddd', 12), item('ليارة', 'eeee', 11)],
};

const words = (...list: readonly string[]): readonly Word[] =>
  list.map((word) => ({ word, useCount: 5, finalUseCount: 2 }));

describe('wordEndingLabel', () => {
  it('names a one-letter ending by its letter alone, since the list heading already says what the items are', () => {
    expect(wordEndingLabel({ ending: 'م' }, 'ar')).toBe('الميم (م)');
  });

  it('shows a longer ending as its letters', () => {
    expect(wordEndingLabel({ ending: 'يارة' }, 'ar')).toBe('يارة');
  });
});

describe('wordEndingHeading', () => {
  it('names a longer ending by its letters', () => {
    expect(wordEndingHeading({ ending: 'يارة' }, 'ar')).toBe('كلمات تنتهي بـ يارة');
  });

  it('names a one-letter ending by its letter', () => {
    expect(wordEndingHeading({ ending: 'م' }, 'ar')).toBe('كلمات تنتهي بحرف الميم (م)');
  });

  it('has a name for each of the 36 letters', () => {
    expect(Object.keys(LETTER_NAMES)).toHaveLength(36);
  });
});

describe('buildWordEndingSeo', () => {
  it('carries the brand in the title', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة'),
      cursor: undefined,
      locale: 'ar',
    });
    expect(seo.title).toBe(`كلمات تنتهي بـ يارة | ${SITE_NAME_AR}`);
  });

  it('names the count and the first five words in the description', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة', 'زيارة', 'طيارة', 'حيارة', 'ديارة', 'نيارة'),
      cursor: undefined,
      locale: 'ar',
    });
    expect(seo.description).toContain('٦٦ كلمة');
    expect(seo.description).toContain('سيارة، زيارة، طيارة، حيارة، ديارة');
    expect(seo.description).not.toContain('نيارة');
  });

  it('keeps the description inside the smoke limits', () => {
    const big = { ...yara, ending: 'ا', wordCount: 72501, shorter: [] };
    const small = { ...yara, wordCount: 10 };
    for (const seo of [
      buildWordEndingSeo({ wordEnding: big, words: words('أنا'), cursor: undefined, locale: 'ar' }),
      buildWordEndingSeo({
        wordEnding: small,
        words: words('مستشاريارة', 'متطايريارة', 'مستنيريارة', 'متساويارة', 'مستديريارة'),
        cursor: undefined,
        locale: 'ar',
      }),
    ]) {
      expect(seo.description.length).toBeGreaterThanOrEqual(60);
      expect(seo.description.length).toBeLessThanOrEqual(320);
    }
  });

  it('runs the breadcrumb from home through each shorter ending', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة'),
      cursor: undefined,
      locale: 'ar',
    });
    expect(seo.crumbItems.map((crumb) => crumb.path)).toEqual([
      '/',
      '/words',
      '/words/aaaa',
      '/words/bbbb',
      '/words/cccc',
      '/words/AbCd',
    ]);
  });

  it('names each breadcrumb step by its letters alone', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة'),
      cursor: undefined,
      locale: 'ar',
    });
    expect(seo.crumbItems.map((crumb) => crumb.name)).toEqual([
      SITE_NAME_AR,
      'الكلمات',
      'ة',
      'رة',
      'ارة',
      'يارة',
    ]);
  });

  it('lists the longer endings in the collection page', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة'),
      cursor: undefined,
      locale: 'ar',
    });
    const [page] = seo.jsonLd;
    expect(page.mainEntity.itemListElement.map((entry) => entry.item.url)).toEqual([
      `${SITE_URL}/words/dddd`,
      `${SITE_URL}/words/eeee`,
    ]);
  });

  it('lists only the longer endings that have the page locale', () => {
    const seo = buildWordEndingSeo({
      wordEnding: {
        ...yara,
        shorter: [],
        longer: [
          {
            ...item('ميارة', 'dddd', 12),
            translation: { label: 'miyara', description: 'Words ending in miyara', locale: 'en' },
          },
          item('ليارة', 'eeee', 11),
        ],
      },
      words: words('سيارة'),
      cursor: undefined,
      locale: 'en',
    });
    const [page] = seo.jsonLd;
    expect(page.mainEntity.itemListElement.map((entry) => entry.item.url)).toEqual([
      `${SITE_URL}/en/words/dddd`,
    ]);
  });

  it('keeps the cursor in the url of a later page', () => {
    const seo = buildWordEndingSeo({
      wordEnding: yara,
      words: words('سيارة'),
      cursor: 'c',
      locale: 'ar',
    });
    const [page] = seo.jsonLd;
    expect(page.url).toBe(`${SITE_URL}/words/AbCd?cursor=c`);
  });
});

describe('buildWordEndingsIndexSeo', () => {
  it('lists every letter in the collection page', () => {
    const seo = buildWordEndingsIndexSeo(
      [item('ا', 'zHmY', 72501), item('م', 'mmmm', 30000)],
      'ar'
    );
    const [page, crumbs] = seo.jsonLd;
    expect(seo.title).toBe(`كلمات تنتهي بحرف | ${SITE_NAME_AR}`);
    expect(page.mainEntity.itemListElement.map((entry) => entry.item.url)).toEqual([
      `${SITE_URL}/words/zHmY`,
      `${SITE_URL}/words/mmmm`,
    ]);
    expect(crumbs.itemListElement.map((entry) => entry.item)).toEqual([
      `${SITE_URL}/`,
      `${SITE_URL}/words`,
    ]);
  });
});
