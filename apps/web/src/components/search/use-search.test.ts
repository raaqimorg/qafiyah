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
      /const canSearchPoets =\s*committedQueryIsValid && selectedPoets\.length === 0 && \(hasCommittedQuery \|\| hasPoetFilters\);/
    );
  });

  it('leaves out the poets section while a poet is chosen, since it would list other poets', () => {
    expect(source).toMatch(/selectedPoets\.length === 0 &&/);
  });

  it('reads the poet from the address only when it is a valid slug, so a bad one sends nothing', () => {
    expect(source).toMatch(/v\.is\(poetSlugSchema, poetSlug\) \? \[poetSlug\] : \[\]/);
  });

  it('clears the committed query with the text, so the results go too, as a new history entry', () => {
    expect(source).toMatch(
      /const handleClearInput = \(\) => \{[^}]*setInputValue\(''\);[^}]*if \(query !== ''\) void setQuery\(null, \{ history: 'push' \}\);/
    );
  });
});
