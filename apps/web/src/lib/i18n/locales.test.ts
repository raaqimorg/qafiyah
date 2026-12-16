import { describe, expect, it } from 'vitest';

import {
  knownTranslatedLocales,
  localePath,
  localeRoute,
  resolveLocale,
  TRANSLATED_LOCALES,
} from './locales';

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

describe('localeRoute', () => {
  it('maps a locale page to its path', () => {
    expect(localeRoute('/en/poets')).toEqual({ locale: 'en', path: '/poets' });
  });
  it('refuses a double slash after the locale prefix', () => {
    expect(localeRoute('/en//poets')).toBeNull();
    expect(localeRoute('/en//x/auth/logout')).toBeNull();
  });
});
