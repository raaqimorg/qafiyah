import { describe, expect, test } from 'vitest';

import { COUNT_NOUN_FORMS } from '@/lib/i18n/messages/ar-count-nouns';

import { type ArabicNounForms, countedNoun, formatArabicCount } from './arabic-count';

describe('formatArabicCount', () => {
  const carForms: ArabicNounForms = {
    singular: 'سيارة',
    accusative: 'سيارة',
    dual: 'سيارتان',
    plural: 'سيارات',
  };
  const poetForms: ArabicNounForms = {
    singular: 'شاعر',
    accusative: 'شاعرا',
    dual: 'شاعران',
    plural: 'شعراء',
  };

  test.each([
    [1, 'شاعر'],
    [2, 'شاعران'],
    [3, '٣ شعراء'],
    [10, '١٠ شعراء'],
    [11, '١١ شاعرا'],
    [25, '٢٥ شاعرا'],
    [99, '٩٩ شاعرا'],
    [100, '١٠٠ شاعر'],
    [111, '١١١ شاعرا'],
    [500, '٥٠٠ شاعر'],
  ])('counts %d of a masculine noun with the right form', (count, expected) => {
    expect(formatArabicCount({ count, nounForms: poetForms })).toBe(expected);
  });

  test.each([
    [0, 'لا سيارة'],
    [1, 'سيارة'],
    [2, 'سيارتان'],
    [5, '٥ سيارات'],
    [10, '١٠ سيارات'],
    [11, '١١ سيارة'],
    [15, '١٥ سيارة'],
    [-3, '٣ سيارات'],
    [100, '١٠٠ سيارة'],
    [102, '١٠٢ سيارة'],
    [103, '١٠٣ سيارات'],
    [110, '١١٠ سيارات'],
    [111, '١١١ سيارة'],
    [1005, '١٬٠٠٥ سيارات'],
  ])('handles count %d', (count, expected) => {
    expect(formatArabicCount({ count, nounForms: carForms })).toBe(expected);
  });

  test.each([
    [3.7, '٣٫٧ سيارة'],
    [-2.5, '٢٫٥ سيارة'],
    [0.1, '٠٫١ سيارة'],
  ])('renders non-integer count %d as singular', (count, expected) => {
    expect(formatArabicCount({ count, nounForms: carForms })).toBe(expected);
  });
});

describe('formatArabicCount with COUNT_NOUN_FORMS.verses', () => {
  test.each([
    [1, 'بيت'],
    [2, 'بيتان'],
    [3, '٣ أبيات'],
    [10, '١٠ أبيات'],
    [11, '١١ بيتا'],
    [100, '١٠٠ بيت'],
    [1338, '١٬٣٣٨ بيتا'],
  ])('renders %d verses', (count, expected) => {
    expect(formatArabicCount({ count, nounForms: COUNT_NOUN_FORMS.verses })).toBe(expected);
  });
});

describe('countedNoun', () => {
  const requestForms: ArabicNounForms = {
    singular: 'طلب',
    accusative: 'طلبا',
    dual: 'طلبان',
    plural: 'طلبات',
  };

  test.each([
    [5, 'طلبات'],
    [60, 'طلبا'],
    [500, 'طلب'],
    [5000, 'طلب'],
  ])('gives %d the noun written after its digits', (count, expected) => {
    expect(countedNoun(count, requestForms)).toBe(expected);
  });
});
