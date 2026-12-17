import { describe, expect, it } from 'vitest';

import { parseInternalApiUrl } from './env';

describe('parseInternalApiUrl', () => {
  it('defaults to the local API dev server when unset', () => {
    expect(parseInternalApiUrl(undefined)).toBe('http://localhost:8787');
  });

  it('returns a provided valid URL unchanged', () => {
    expect(parseInternalApiUrl('http://api:8787')).toBe('http://api:8787');
  });

  it('throws on a non-URL value', () => {
    expect(() => parseInternalApiUrl('not-a-url')).toThrow('INTERNAL_API_URL');
  });
});
