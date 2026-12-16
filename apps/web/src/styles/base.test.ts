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

describe('taps on controls', () => {
  it('turns off double-tap zoom on links, buttons, and fields, so a quick second tap never zooms the page', () => {
    expect(css).toMatch(
      /a,\s*button,\s*\[role="button"\],\s*input,\s*label,\s*select,\s*summary,\s*textarea \{\s*touch-action: manipulation;\s*\}/
    );
  });
});

describe('icons beside a control label', () => {
  it('centers the label by its letters, so an icon beside it lines up in Arabic and in English', () => {
    expect(css).toMatch(
      /:lang\(ar\) :where\(button, \[role="button"\]\):has\(> svg\) > span:not\(\.sr-only\) \{\s*text-box: trim-both ex alphabetic;\s*\}/
    );
    expect(css).toMatch(
      /:lang\(en\) :where\(button, \[role="button"\]\):has\(> svg\) > span:not\(\.sr-only\) \{\s*text-box: trim-both cap alphabetic;\s*\}/
    );
  });
});
