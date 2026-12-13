import { describe, expect, it } from 'vitest';

import { knownTranslatedLocales, localePath, resolveLocale, TRANSLATED_LOCALES } from './locales';

describe('resolveLocale', () => {
  it('accepts a configured translated locale', () => {
    expect(resolveLocale('en')).toBe('en');
  });

  it('rejects Arabic, unknown codes, and a missing value', () => {
    expect(resolveLocale('ar')).toBeNull();
    expect(resolveLocale('xx')).toBeNull();
    expect(resolveLocale('EN')).toBeNull();
    expect(resolveLocale(undefined)).toBeNull();
  });
});

describe('TRANSLATED_LOCALES', () => {
  it('never holds Arabic', () => {
    expect(TRANSLATED_LOCALES).not.toContain('ar');
  });
});

describe('knownTranslatedLocales', () => {
  it('keeps only configured locales, in configuration order', () => {
    expect(knownTranslatedLocales(['ja', 'en', 'ar'])).toEqual(['en']);
  });
});

describe('localePath', () => {
  it('prefixes a path with the locale', () => {
    expect(localePath('en', '/poems/rHUD')).toBe('/en/poems/rHUD');
  });

  it('maps the home page to the bare prefix', () => {
    expect(localePath('en', '/')).toBe('/en');
  });

  it('keeps the query of a home page link on the bare prefix', () => {
    expect(localePath('en', '/?q=%D9%84%D9%83')).toBe('/en?q=%D9%84%D9%83');
  });
});
