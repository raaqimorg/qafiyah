import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');

describe('home page', () => {
  it('has no text that is hidden from every reader, since the meta description already carries it', () => {
    expect(source).not.toMatch(/aria-hidden="true"[^>]*>\s*\{messages\.homeDescription\}/);
  });
});
