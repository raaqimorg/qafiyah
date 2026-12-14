import { describe, expect, it } from 'vitest';

import { optionId } from './select';

describe('optionId', () => {
  it('scopes option ids to their listbox, so two selects never share an id', () => {
    expect(optionId('a', 0)).not.toBe(optionId('b', 0));
  });
});
