import { describe, expect, it } from 'vitest';

import { buildAlternates } from './alternates';

describe('buildAlternates', () => {
  it('returns nothing when the page has no configured translation', () => {
    expect(buildAlternates('/poems/rHUD', [])).toEqual([]);
    expect(buildAlternates('/poems/rHUD', ['ja'])).toEqual([]);
  });

  it('lists Arabic, each translation, and x-default pointing at Arabic', () => {
    expect(buildAlternates('/poems/rHUD', ['en'])).toEqual([
      { hreflang: 'ar', href: '/poems/rHUD' },
      { hreflang: 'en', href: '/en/poems/rHUD' },
      { hreflang: 'x-default', href: '/poems/rHUD' },
    ]);
  });

  it('maps the home page to the bare locale prefix', () => {
    expect(buildAlternates('/', ['en'])).toContainEqual({ hreflang: 'en', href: '/en' });
  });
});
