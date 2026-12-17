import { describe, expect, it } from 'vitest';

import { MAX_HIGHLIGHT_TERM_LENGTH } from '@/lib/poems/highlight';

import { getVerseHighlightText } from './verse-highlight-text';

describe('getVerseHighlightText', () => {
  it('is the first part, trimmed', () => {
    expect(getVerseHighlightText(['  قفا نبك  ', 'بسقط اللوى'])).toBe('قفا نبك');
  });

  it('cuts a long first part at a word boundary within the highlight limit', () => {
    const long = Array.from({ length: 30 }, () => 'كلمة').join(' ');
    const term = getVerseHighlightText([long, 'x']);
    expect(term.length).toBeLessThanOrEqual(MAX_HIGHLIGHT_TERM_LENGTH);
    expect(long.startsWith(term)).toBe(true);
    expect(term.endsWith(' ')).toBe(false);
  });
});
