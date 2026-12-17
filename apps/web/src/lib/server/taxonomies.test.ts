import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EraSlug, MeterSlug } from '@/lib/api/brands';

vi.mock('./client', () => ({
  apiServer: { GET: vi.fn() },
}));

import { failure, ok, okInLocale } from '@/test/api-results';

import { apiServer } from './client';
import { allEras, getMeter, getRhyme, getTheme } from './taxonomies';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const ERA = { name: 'الجاهلي', slug: 'jahili' as EraSlug, poemCount: 31, poetCount: 12 };
const METER = { name: 'الطويل', slug: 'altawil' as MeterSlug, poemCount: 12, poetCount: 9 };

beforeEach(() => {
  get.mockReset();
});

describe('allEras', () => {
  it('returns the list data', async () => {
    get.mockResolvedValue(ok({ data: [ERA] }));
    const eras = await allEras();
    expect(eras).toHaveLength(1);
    expect(eras[0]?.poetCount).toBe(12);
    expect(get).toHaveBeenCalledWith('/eras', { params: { query: {} } });
  });
});

describe('getMeter', () => {
  it('returns the unwrapped meter on success', async () => {
    get.mockResolvedValue(okInLocale({ data: METER }, 'ar'));
    expect(await getMeter('altawil' as MeterSlug)).toEqual(METER);
    expect(get).toHaveBeenCalledWith('/meters/{slug}', {
      params: { path: { slug: 'altawil' }, query: {} },
    });
  });

  it('asks for the English meter and returns it only when the API answers in English', async () => {
    get.mockResolvedValue(okInLocale({ data: METER }, 'en'));
    expect(await getMeter('altawil' as MeterSlug, 'en')).toEqual(METER);
    expect(get).toHaveBeenCalledWith('/meters/{slug}', {
      params: { path: { slug: 'altawil' }, query: { locale: 'en' } },
    });
    get.mockResolvedValue(okInLocale({ data: METER }, 'ar'));
    expect(await getMeter('altawil' as MeterSlug, 'en')).toBeNull();
  });

  it('returns null on a 404', async () => {
    get.mockResolvedValue(failure(404));
    expect(await getMeter('missing' as MeterSlug)).toBeNull();
  });

  it('rethrows on a 500', async () => {
    get.mockResolvedValue(failure(500));
    await expect(getMeter('boom' as MeterSlug)).rejects.toThrow();
  });
});

describe('getRhyme and getTheme', () => {
  it('delegate to the matching endpoint', async () => {
    get.mockResolvedValue(okInLocale({ data: METER }, 'ar'));
    await getRhyme('meem' as never);
    expect(get).toHaveBeenCalledWith('/rhymes/{slug}', {
      params: { path: { slug: 'meem' }, query: {} },
    });
    await getTheme('alnasib' as never);
    expect(get).toHaveBeenCalledWith('/themes/{slug}', {
      params: { path: { slug: 'alnasib' }, query: {} },
    });
  });
});
