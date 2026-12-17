import { describe, expect, it } from 'vitest';

import { knownTermName } from './known-term-name';

describe('knownTermName', () => {
  it('gives the name of a known term', () => {
    expect(knownTermName({ name: 'الطويل', slug: 'altawil' })).toBe('الطويل');
  });

  it('gives nothing for the unknown term or a missing one', () => {
    expect(knownTermName({ name: 'غير معروف', slug: 'ghayrmaruf' })).toBeUndefined();
    expect(knownTermName(undefined)).toBeUndefined();
  });
});
