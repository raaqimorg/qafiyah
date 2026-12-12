import { describe, expect, it } from 'vitest';

import { localeHead } from './locale-head';

const BASE = {
  locale: 'en',
  arabicPath: '/meters/altawil',
  locales: ['en'],
  title: 'Al-Tawil',
  description: 'Poems in the al-tawil meter.',
  crumbs: [{ name: 'Meters', arabicPath: '/meters' }],
} as const;

describe('localeHead', () => {
  it('canonicalizes to the locale page and lists the alternates on the first page', () => {
    const head = localeHead(BASE);
    expect(head.canonical).toBe('/en/meters/altawil');
    expect(head.title).toBe('Al-Tawil | Qafiyah');
    expect(head.robotsIndex).toBe(true);
    expect(head.alternates.map((alternate) => alternate.hreflang)).toEqual([
      'ar',
      'en',
      'x-default',
    ]);
  });

  it('drops the alternates on a later page', () => {
    const head = localeHead({ ...BASE, arabicPagePath: '/meters/altawil?cursor=abc' });
    expect(head.canonical).toBe('/en/meters/altawil?cursor=abc');
    expect(head.alternates).toEqual([]);
  });
});
