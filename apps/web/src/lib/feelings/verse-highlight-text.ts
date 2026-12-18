import { MAX_HIGHLIGHT_WORD_LENGTH } from '@/lib/poems/highlight';

export function getVerseHighlightText(parts: readonly string[]): string {
  const first = (parts[0] ?? '').trim();
  if (first.length <= MAX_HIGHLIGHT_WORD_LENGTH) return first;
  const cut = first.slice(0, MAX_HIGHLIGHT_WORD_LENGTH + 1);
  return cut.slice(0, cut.lastIndexOf(' ')).trim();
}
