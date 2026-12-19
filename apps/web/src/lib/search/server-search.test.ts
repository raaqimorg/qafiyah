import { describe, expect, it } from 'vitest';

import { serverSearchOf } from './server-search';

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
