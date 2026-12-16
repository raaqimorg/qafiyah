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

  it('gives the phone avatar link a 44 px hit area around its 20 px and 24 px circles', () => {
    expect(source).toContain("after:-inset-3 after:content-[''] xxs:after:-inset-2.5");
    expect(source).toContain('size-5 items-center justify-center xxs:size-6');
  });

  it('pads the account link like the other header links', () => {
    const nav = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    const pad = /DESKTOP_LINK = cn\([^\n]*/.exec(nav)?.[0] ?? '';
    const own = /NAV_ITEM = cn\([^\n]*/.exec(source)?.[0] ?? '';
    for (const classes of [pad, own]) {
      expect(classes).toContain('px-1.5');
      expect(classes).toContain('xl:px-1');
    }
    expect(own).not.toContain('sm:px-3');
  });

  it('sizes the loading placeholder by the real label, so the nav does not move when the link replaces it', () => {
    const skeleton = source.slice(
      source.indexOf('function renderSkeleton'),
      source.indexOf('function renderState')
    );
    expect(skeleton).toContain('NAV_ITEM');
    expect(skeleton).toMatch(/text-transparent[^\n]*>\s*\{label\}/);
    expect(skeleton).toContain("avatarVariants({ size: 'sm' })");
  });

  it('shows the account label beside the avatar only from the lg width, and keeps it for screen readers below', () => {
    expect(source).toContain("const LABEL = 'sr-only lg:not-sr-only'");
    expect(source.match(/<span className=\{LABEL\}>\{link\.label\}<\/span>/g)).toHaveLength(2);
    expect(source).toContain('lg:min-w-28');
    expect(source).not.toMatch(/'hidden min-w-28/);
  });
});
