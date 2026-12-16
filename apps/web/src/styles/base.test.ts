import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const html = /@layer base \{\s*html \{([^}]*)\}/.exec(css)?.[1] ?? '';

describe('page scrolling under the sticky nav', () => {
  it('keeps a focused or linked element below the nav, which is at most 72 px tall', () => {
    expect(html).toContain('scroll-padding-top: 5rem;');
  });
});
