import { sanitizeArabicInput, sanitizeArabicOrLatinInput, stripInputNoise } from '@/lib/arabic';
import { DEFAULT_LOCALE, MAX_SEARCH_QUERY_LENGTH } from '@qafiyah/config';

import type { Messages } from '@/lib/i18n/messages/types';

export function validateQueryLength(input: string, messages: Messages): string | null {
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
  if (stripInputNoise(raw) !== sanitized) return messages.search.unsupportedQueryError;
  return validateQueryLength(sanitized, messages);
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
  const error = validateQueryLength(query, messages);
  if (error !== null) return { error, submits: false };
  return { error: query === '' ? shownError : null, submits: true };
}
