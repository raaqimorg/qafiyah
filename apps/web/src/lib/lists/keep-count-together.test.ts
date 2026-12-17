import { describe, expect, it } from 'vitest';

import { keepCountTogether } from './keep-count-together';

describe('keepCountTogether', () => {
  it('keeps a trailing count in parentheses on one line', () => {
    expect(keepCountTogether('Poems on al-Basit (24,180 poems)')).toBe(
      'Poems on al-Basit (24,180\u00A0poems)'
    );
    expect(keepCountTogether('All meters')).toBe('All meters');
  });
});
