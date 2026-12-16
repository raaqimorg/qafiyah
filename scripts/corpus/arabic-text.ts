const DIACRITICS_REGEX = /[ً-ٰٟۖ-ۭـ]/g;
const NON_LETTER_REGEX = /[^ء-غف-ي]/g;

export function stripDiacritics(text: string): string {
  return text.replaceAll(DIACRITICS_REGEX, '');
}

export function lettersOnly(text: string): string {
  return stripDiacritics(text).replaceAll(NON_LETTER_REGEX, '');
}
