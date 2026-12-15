import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');

describe('account page', () => {
  it('lines the email up under the name in both directions and cuts a long one at its end', () => {
    expect(source).toMatch(/<p class="[^"]*\brtl:text-end\b[^"]*" dir="ltr">\s*\{viewer\.email\}/);
    expect(source).not.toMatch(
      /<p class="[^"]*(?<!rtl:)\btext-end\b[^"]*" dir="ltr">\s*\{viewer\.email\}/
    );
  });

  it('names the plan in the page language instead of showing its slug', () => {
    expect(source).toContain('{text.planName(account.plan)}');
  });

  it('rounds the profile photo itself, since the avatar does not clip its children', () => {
    expect(source).toMatch(/<img[^>]*class="[^"]*\brounded-full\b/);
  });
});
