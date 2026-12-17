import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'poet-poems.tsx'), 'utf8');

describe('the poet poems island source', () => {
  it('uses the note pair on the poem count', () => {
    expect(source).not.toContain('text-caption text-text-subtle');
  });

  it('reads messages one way', () => {
    expect(source).not.toContain('useMessages(props.locale)');
  });
});
