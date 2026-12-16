import { sanitizeArabicInput, sanitizeArabicOrLatinInput, stripInputNoise } from '@/lib/arabic';
import { DEFAULT_LOCALE, MAX_SEARCH_QUERY_LENGTH } from '@qafiyah/config';

import type { Messages } from '@/lib/i18n/messages/types';

export function validateText(input: string, messages: Messages): string | null {
  if (input.length > MAX_SEARCH_QUERY_LENGTH) {
    return messages.search.maxLengthErrorTemplate.replace('{n}', String(MAX_SEARCH_QUERY_LENGTH));
  }
  return null;
}

export function sanitizeQueryInput(raw: string, messages: Messages): string {
  return messages.locale === DEFAULT_LOCALE
    ? sanitizeArabicInput(raw)
    : sanitizeArabicOrLatinInput(raw);
}

export function queryInputError(raw: string, messages: Messages): string | null {
  const sanitized = sanitizeQueryInput(raw, messages);
  if (stripInputNoise(raw) !== sanitized) return messages.search.arabicOnlyError;
  return validateText(sanitized, messages);
}

type SubmitOutcome = {
  readonly error: string | null;
  readonly submits: boolean;
};

export function submitSearchText(
  query: string,
  shownError: string | null,
  messages: Messages
): SubmitOutcome {
  const error = validateText(query, messages);
  if (error !== null) return { error, submits: false };
  return { error: query === '' ? shownError : null, submits: true };
}

export function splitCsvIds(value: string | readonly string[]): readonly string[] {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return value.filter((entry) => entry.trim() !== '');
}

export function createCsvFilterSetter(setter: (value: string | null) => unknown) {
  return (value: string | string[]) => {
    const joined = Array.isArray(value)
      ? value
          .map((entry) => entry.trim())
          .filter(Boolean)
          .join(',')
      : value.trim();
    void setter(joined || null);
  };
}
