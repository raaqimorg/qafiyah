import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const source = readFileSync(
  fileURLToPath(new URL('./account-control.tsx', import.meta.url)),
  'utf8'
);

describe('AccountControl', () => {
  it('draws the desktop account link with the nav link recipe, like its neighbours', () => {
    expect(source).toContain("textLinkVariants({ variant: 'nav' })");
  });

  it('draws every avatar from the avatar recipe', () => {
    expect(source).toContain('avatarVariants(');
    expect(source).not.toContain('rounded-full bg-cover');
  });

  it('gives the phone avatar link a 44 px hit area around its 24 px circle', () => {
    expect(source).toContain("after:-inset-2.5 after:content-['']");
  });
});
