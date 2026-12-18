import { describe, expect, it } from 'vitest';

import { messagesFor } from '@/lib/i18n/messages';

import {
  excerptAtWordBoundary,
  sanitizeMetaText,
  truncateMetaText,
  withBrand,
  withPageNumber,
} from './meta-text';

describe('sanitizeMetaText', () => {
  it('strips quotes and backslashes and collapses whitespace', () => {
    expect(sanitizeMetaText('شاعرة "سورية"  معاصرة\\')).toBe('شاعرة سورية معاصرة');
  });

  it('keeps an apostrophe inside a Latin word, as in English names', () => {
    expect(sanitizeMetaText("Mu'allaqa of Imru' al-Qais, don't")).toBe(
      "Mu'allaqa of Imru' al-Qais, don't"
    );
  });

  it('still strips an apostrophe that follows no Latin letter', () => {
    expect(sanitizeMetaText("'quoted' نص' x")).toBe("quoted' نص x");
  });

  it('trims surrounding whitespace', () => {
    expect(sanitizeMetaText('  نص  ')).toBe('نص');
  });
});

describe('truncateMetaText', () => {
  it('keeps text at or under the optimal length unchanged', () => {
    expect(truncateMetaText('قصير')).toBe('قصير');
  });

  it('cuts anything longer to exactly the optimal length', () => {
    const long = 'x'.repeat(400);
    expect(truncateMetaText(long)).toHaveLength(300);
  });
});

describe('excerptAtWordBoundary', () => {
  it('returns the whole value when it fits', () => {
    expect(excerptAtWordBoundary('كلمة واحدة', 20)).toBe('كلمة واحدة');
  });

  it('cuts back to the last space so it never splits a word', () => {
    const cut = excerptAtWordBoundary('one two three four', 14);
    expect(cut).toBe('one two three');
    expect(cut.length).toBeLessThanOrEqual(14);
  });

  it('returns the raw cut when there is no space to cut on', () => {
    expect(excerptAtWordBoundary('abcdefghij', 5)).toBe('abcde');
  });
});

describe('withPageNumber', () => {
  it('leaves the first page as it is', () => {
    expect(withPageNumber('ديوان المتنبي', 1, messagesFor('ar'))).toBe('ديوان المتنبي');
  });

  it('adds the page number in Arabic digits from page 2 on', () => {
    expect(withPageNumber('ديوان المتنبي', 12, messagesFor('ar'))).toBe('ديوان المتنبي، الصفحة ١٢');
  });

  it('adds the page number in English on English pages', () => {
    expect(withPageNumber('Poems of al-Mutanabbi', 2, messagesFor('en'))).toBe(
      'Poems of al-Mutanabbi, page 2'
    );
  });
});

describe('withBrand', () => {
  it('appends the site brand', () => {
    expect(withBrand('ديوان المتنبي')).toBe('ديوان المتنبي | قافية');
  });
});
