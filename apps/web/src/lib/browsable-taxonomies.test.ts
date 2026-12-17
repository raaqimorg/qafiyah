import { describe, expect, it } from 'vitest';

import { isBrowsableTaxonomy } from './browsable-taxonomies';

describe('isBrowsableTaxonomy', () => {
  it('accepts the four browsable taxonomies and nothing else', () => {
    for (const taxonomy of ['meters', 'rhymes', 'themes', 'collections']) {
      expect(isBrowsableTaxonomy(taxonomy)).toBe(true);
    }
    for (const other of ['poets', 'words', 'feelings', 'meter', '', undefined]) {
      expect(isBrowsableTaxonomy(other)).toBe(false);
    }
  });
});
