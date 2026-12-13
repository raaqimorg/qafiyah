import { describe, expect, it, test } from 'vitest';

import { VERSES_NOUN_FORMS } from '@/lib/constants/taxonomy-data';

import {
  type ArabicNounForms,
  countedNoun,
  formatArabicCount,
  formatArabicNumber,
  NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX,
  sanitizeArabicInput,
  sanitizeArabicOrLatinInput,
  stripInputNoise,
  stripTashkeel,
  toArabicDigits,
} from './arabic';

describe('toArabicDigits', () => {
  it('converts western digits to Arabic-Indic digits', () => {
    expect(toArabicDigits(0)).toBe('٠');
    expect(toArabicDigits(1)).toBe('١');
    expect(toArabicDigits(9)).toBe('٩');
  });

  it('converts a multi-digit number', () => {
    expect(toArabicDigits(123)).toBe('١٢٣');
  });

  it('converts a string input', () => {
    expect(toArabicDigits('456')).toBe('٤٥٦');
  });

  it('handles zero', () => {
    expect(toArabicDigits(0)).toBe('٠');
  });

  it('leaves non-digit characters unchanged', () => {
    expect(toArabicDigits('abc')).toBe('abc');
  });

  it('falls back to original digit when not in ARABIC_DIGITS_MAP (edge case)', () => {
    expect(toArabicDigits('0123456789').length).toBe(10);
  });

  it('converts all ten digits', () => {
    expect(toArabicDigits('0123456789')).toBe('٠١٢٣٤٥٦٧٨٩');
  });
});

describe('formatArabicNumber', () => {
  test.each([
    [0, '٠'],
    [7, '٧'],
    [999, '٩٩٩'],
    [1338, '١٬٣٣٨'],
    [39456, '٣٩٬٤٥٦'],
    [1234567, '١٬٢٣٤٬٥٦٧'],
  ])('renders %d in Arabic digits with the thousands separator', (value, expected) => {
    expect(formatArabicNumber(value)).toBe(expected);
  });
});

describe('sanitizeArabicOrLatinInput', () => {
  it('keeps Latin and Arabic letters, apostrophes, and hyphens, and strips the rest', () => {
    expect(sanitizeArabicOrLatinInput("Imru' al-Qais يا صديقي! 12")).toBe(
      "Imru' al-Qais يا صديقي 12"
    );
  });

  it('keeps Latin letters with accents', () => {
    expect(sanitizeArabicOrLatinInput('café')).toBe('café');
  });
});

describe('sanitizeArabicInput', () => {
  it('strips non-Arabic letters and collapses whitespace', () => {
    expect(sanitizeArabicInput('hello يا صديقي  123')).toBe('يا صديقي 123');
  });

  it('keeps Western digits, because search treats them like Arabic-Indic digits', () => {
    expect(sanitizeArabicInput('33')).toBe('33');
    expect(sanitizeArabicInput('٣٣')).toBe('٣٣');
  });

  it('leaves nothing behind when the pasted text has no Arabic', () => {
    expect(sanitizeArabicInput('hello world')).toBe('');
  });

  it('strips invisible bidi marks that browsers add when copying Arabic text', () => {
    const pasted = '‏يا صديقي‎ الحبيب‪';
    expect(sanitizeArabicInput(pasted)).toBe('يا صديقي الحبيب');
  });

  it('keeps two words apart when punctuation sits between them', () => {
    expect(sanitizeArabicInput('يمة...تخلي عمة')).toBe('يمة تخلي عمة');
  });

  it('turns letters pasted from a PDF into plain Arabic letters', () => {
    expect(sanitizeArabicInput('\uFECB\uFEE8\uFE98\uFEAE\uFE93 \uFE91\uFEE6')).toBe('عنترة بن');
  });

  it('composes a decomposed hamza', () => {
    expect(sanitizeArabicInput('\u0627\u0654\u062D\u0645\u062F')).toBe('\u0623\u062D\u0645\u062F');
  });
});

describe('stripInputNoise', () => {
  it('drops invisible bidi marks so they match sanitizeArabicInput output', () => {
    const pasted = '‏يا صديقي‎ الحبيب‪';
    expect(stripInputNoise(pasted)).toBe(sanitizeArabicInput(pasted));
  });

  it('still collapses whitespace runs without treating them as foreign input', () => {
    expect(stripInputNoise('يا   صديقي')).toBe('يا صديقي');
  });

  it('drops leading whitespace the same way sanitizeArabicInput does', () => {
    expect(stripInputNoise('  يا صديقي')).toBe(sanitizeArabicInput('  يا صديقي'));
  });

  it('treats PDF letters as Arabic so they raise no foreign-input error', () => {
    const pasted = '\uFECB\uFEE8\uFE98\uFEAE\uFE93';
    expect(stripInputNoise(pasted)).toBe(sanitizeArabicInput(pasted));
  });
});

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

describe('formatArabicCount with VERSES_NOUN_FORMS', () => {
  test.each([
    [1, 'بيت'],
    [2, 'بيتان'],
    [3, '٣ أبيات'],
    [10, '١٠ أبيات'],
    [11, '١١ بيتا'],
    [100, '١٠٠ بيت'],
    [1338, '١٬٣٣٨ بيتا'],
  ])('renders %d verses', (count, expected) => {
    expect(formatArabicCount({ count, nounForms: VERSES_NOUN_FORMS })).toBe(expected);
  });
});

describe('stripTashkeel', () => {
  it('removes harakat and tatweel but keeps the letters', () => {
    expect(stripTashkeel('المُتَنَبِّي')).toBe('المتنبي');
  });

  it('removes the tatweel elongation mark', () => {
    expect(stripTashkeel('كتــاب')).toBe('كتاب');
  });

  it('leaves unvocalized text unchanged', () => {
    expect(stripTashkeel('قافية')).toBe('قافية');
  });
});

describe('NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX', () => {
  it('matches everything but the basic Arabic block, Western digits, and whitespace', () => {
    expect('حب'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('حب');
    expect('abc'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('');
    expect('33'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('33');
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
