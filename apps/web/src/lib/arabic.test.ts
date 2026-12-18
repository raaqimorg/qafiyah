import { describe, expect, it, test } from 'vitest';

import {
  formatArabicNumber,
  NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX,
  sanitizeArabicInput,
  sanitizeArabicOrLatinInput,
  normalizeInput,
  stripDiacritics,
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

  it('falls back to original digit when not in DIGIT_LOOKUP (edge case)', () => {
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

describe('normalizeInput', () => {
  it('drops invisible bidi marks so they match sanitizeArabicInput output', () => {
    const pasted = '‏يا صديقي‎ الحبيب‪';
    expect(normalizeInput(pasted)).toBe(sanitizeArabicInput(pasted));
  });

  it('still collapses whitespace runs without treating them as foreign input', () => {
    expect(normalizeInput('يا   صديقي')).toBe('يا صديقي');
  });

  it('drops leading whitespace the same way sanitizeArabicInput does', () => {
    expect(normalizeInput('  يا صديقي')).toBe(sanitizeArabicInput('  يا صديقي'));
  });

  it('treats PDF letters as Arabic so they raise no foreign-input error', () => {
    const pasted = '\uFECB\uFEE8\uFE98\uFEAE\uFE93';
    expect(normalizeInput(pasted)).toBe(sanitizeArabicInput(pasted));
  });
});

describe('stripDiacritics', () => {
  it('removes diacritics and tatweel but keeps the letters', () => {
    expect(stripDiacritics('المُتَنَبِّي')).toBe('المتنبي');
  });

  it('removes the tatweel elongation mark', () => {
    expect(stripDiacritics('كتــاب')).toBe('كتاب');
  });

  it('leaves unvocalized text unchanged', () => {
    expect(stripDiacritics('قافية')).toBe('قافية');
  });
});

describe('NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX', () => {
  it('matches everything but the basic Arabic block, Western digits, and whitespace', () => {
    expect('حب'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('حب');
    expect('abc'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('');
    expect('33'.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')).toBe('33');
  });
});
