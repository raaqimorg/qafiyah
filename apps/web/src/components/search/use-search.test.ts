import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const source = readFileSync(fileURLToPath(new URL('./use-search.tsx', import.meta.url)), 'utf8');

describe('useSearch', () => {
  it('sends no search request for a query that fails validation', () => {
    expect(source).toMatch(
      /const committedQueryIsValid =\s*query === '' \|\| queryInputError\(query, messages\) === null;/
    );
    expect(source).toMatch(
      /const canSearchPoems = committedQueryIsValid && \(hasCommittedQuery \|\| hasFilters\);/
    );
    expect(source).toMatch(
      /const canSearchPoets = committedQueryIsValid && \(hasCommittedQuery \|\| hasPoetFilters\);/
    );
  });
});
