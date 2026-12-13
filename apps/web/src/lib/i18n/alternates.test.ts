import { describe, expect, it } from 'vitest';

import { buildAlternates, otherLanguages } from './alternates';

describe('otherLanguages', () => {
  it('links each other language of the page, and not x-default or the page itself', () => {
    const alternates = buildAlternates('/poems/rHUD', ['en']);
    expect(otherLanguages(alternates, 'ar')).toEqual([{ locale: 'en', href: '/en/poems/rHUD' }]);
    expect(otherLanguages(alternates, 'en')).toEqual([{ locale: 'ar', href: '/poems/rHUD' }]);
  });

  it('links nothing when the page has no translation', () => {
    expect(otherLanguages([], 'ar')).toEqual([]);
  });
});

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
