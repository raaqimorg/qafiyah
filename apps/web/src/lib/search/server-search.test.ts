import { describe, expect, it } from 'vitest';

import { hasStrayParams, serverSearchOf } from './server-search';

describe('serverSearchOf', () => {
  it('keeps the search parameters and drops the rest', () => {
    const url = new URL(
      'https://qafiyah.com/?utm_source=x&q=%D8%B3%D9%84%D8%A7%D9%85&era_slugs=jahili&fbclid=y'
    );
    expect(serverSearchOf(url)).toBe('?q=%D8%B3%D9%84%D8%A7%D9%85&era_slugs=jahili');
  });

  it('is empty when the request holds no search parameter', () => {
    expect(serverSearchOf(new URL('https://qafiyah.com/?utm_source=x'))).toBe('');
  });
});

describe('hasStrayParams', () => {
  it('is false for a search link in any order', () => {
    expect(
      hasStrayParams(new URL('https://qafiyah.com/?era_slugs=jahili,abbasi&q=x&exact=true'))
    ).toBe(false);
  });

  it('is false for the bare page', () => {
    expect(hasStrayParams(new URL('https://qafiyah.com/'))).toBe(false);
  });

  it('is true when any parameter is not a search parameter', () => {
    expect(hasStrayParams(new URL('https://qafiyah.com/?q=x&utm_source=a'))).toBe(true);
    expect(hasStrayParams(new URL('https://qafiyah.com/?Q=x'))).toBe(true);
  });
});
