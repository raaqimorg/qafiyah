import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'module-reload-recovery.astro'), 'utf8');
const recoverOnce = source.slice(
  source.indexOf('const recoverOnce'),
  source.indexOf('window.addEventListener')
);

describe('the module reload recovery', () => {
  it('does not reload when the browser blocks storage, since it could not stop a reload loop', () => {
    expect(recoverOnce.match(/catch \{\s*return;\s*\}/g)).toHaveLength(2);
    expect(recoverOnce).not.toMatch(/catch \{\}/);
  });
});
