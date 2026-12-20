import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'copy-button-script.astro'), 'utf8');

describe('the copy button script', () => {
  it('keeps the idle label of each button from its first click, so a second click does not keep the result label', () => {
    expect(source).toContain('const idleLabels = new WeakMap<HTMLButtonElement, string>()');
    expect(source).toMatch(/idleLabels\.set\(button, label\)/);
    expect(source).toContain('const idleLabel = idleLabelOf(button)');
  });
});
