import { match } from 'ts-pattern';

export type ArabicNounForms = {
  readonly singular: string;
  readonly accusative: string;
  readonly dual: string;
  readonly plural: string;
};

const DIGIT_LOOKUP: Readonly<Record<string, string>> = {
  '0': '٠',
  '1': '١',
  '2': '٢',
  '3': '٣',
  '4': '٤',
  '5': '٥',
  '6': '٦',
  '7': '٧',
  '8': '٨',
  '9': '٩',
};

export function toArabicDigits(input: number | string): string {
  return String(input).replaceAll(/[0-9]/g, (d) => DIGIT_LOOKUP[d] ?? d);
}

const ARABIC_NUMBER_FORMAT = new Intl.NumberFormat('ar-SA');

export function formatArabicNumber(value: number): string {
  return ARABIC_NUMBER_FORMAT.format(value);
}

const ARABIC_PLURAL_RULES = new Intl.PluralRules('ar');

export function countedNoun(count: number, nounForms: ArabicNounForms): string {
  return match(ARABIC_PLURAL_RULES.select(Math.abs(count)))
    .with('few', () => nounForms.plural)
    .with('many', () => nounForms.accusative)
    .with('zero', 'one', 'two', 'other', () => nounForms.singular)
    .exhaustive();
}

export function formatArabicCount({
  count,
  nounForms,
}: {
  readonly count: number;
  readonly nounForms: ArabicNounForms;
}): string {
  const absoluteCount = Math.abs(count);

  return match(ARABIC_PLURAL_RULES.select(absoluteCount))
    .with('zero', () => `لا ${nounForms.singular}`)
    .with('one', () => nounForms.singular)
    .with('two', () => nounForms.dual)
    .with(
      'few',
      'many',
      'other',
      () => `${formatArabicNumber(absoluteCount)} ${countedNoun(absoluteCount, nounForms)}`
    )
    .exhaustive();
}

const NOT_ARABIC_DIGIT_OR_SPACE_REGEX = /[^؀-ۿݐ-ݿࢠ-ࣿ0-9\s]/g;

const NOT_ARABIC_LATIN_DIGIT_OR_SPACE_REGEX = /[^؀-ۿݐ-ݿࢠ-ࣿ\p{Script=Latin}0-9\s'’-]/gu;

const ARABIC_LETTER_REGEX = /[\u0621-\u064A]/;

export function hasArabicLetters(text: string): boolean {
  return ARABIC_LETTER_REGEX.test(text);
}

export const NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX = /[^؀-ۿ0-9\s]/g;

const WHITESPACE_RUN_REGEX = /\s+/g;
const LEADING_WHITESPACE_REGEX = /^\s+/;

const INVISIBLE_FORMATTING_REGEX = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C]/g;

function sanitizeInput(raw: string, notAllowed: RegExp): string {
  return raw
    .normalize('NFKC')
    .replaceAll(INVISIBLE_FORMATTING_REGEX, '')
    .replaceAll(notAllowed, ' ')
    .replaceAll(WHITESPACE_RUN_REGEX, ' ')
    .replace(LEADING_WHITESPACE_REGEX, '');
}

export function sanitizeArabicInput(raw: string): string {
  return sanitizeInput(raw, NOT_ARABIC_DIGIT_OR_SPACE_REGEX);
}

export function sanitizeArabicOrLatinInput(raw: string): string {
  return sanitizeInput(raw, NOT_ARABIC_LATIN_DIGIT_OR_SPACE_REGEX);
}

export function stripInputNoise(raw: string): string {
  return raw
    .normalize('NFKC')
    .replaceAll(INVISIBLE_FORMATTING_REGEX, '')
    .replaceAll(WHITESPACE_RUN_REGEX, ' ')
    .replace(LEADING_WHITESPACE_REGEX, '');
}

const TASHKEEL_REGEX = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

export function stripTashkeel(text: string): string {
  return text.replaceAll(TASHKEEL_REGEX, '');
}
