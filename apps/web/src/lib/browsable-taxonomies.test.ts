import { describe, expect, it } from 'vitest';

import { isBrowsableTaxonomy } from './browsable-taxonomies';

describe('isBrowsableTaxonomy', () => {
  it('accepts the five browsable taxonomies and nothing else', () => {
    for (const taxonomy of ['eras', 'meters', 'rhymes', 'themes', 'collections']) {
      expect(isBrowsableTaxonomy(taxonomy)).toBe(true);
    }
    for (const other of ['poets', 'words', 'feelings', 'meter', 'poem-types', '', undefined]) {
      expect(isBrowsableTaxonomy(other)).toBe(false);
    }
  });
});
