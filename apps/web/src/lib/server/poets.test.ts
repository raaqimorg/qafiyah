import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EraSlug, PoetSlug } from '@/lib/api/brands';

vi.mock('./client', () => ({
  apiServer: { GET: vi.fn() },
}));

import { failure, ok, okInLocale } from '@/test/api-results';

import { apiServer } from './client';
import { findPoet, findPoetFacets, listPoetSlugs, listPoets, findKeptPoetPath } from './poets';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;
const POET = { name: 'ش', slug: 'poet-x' as PoetSlug, poemCount: 3 };

beforeEach(() => {
  get.mockReset();
});

describe('listPoets', () => {
  it('returns the page with its cursors', async () => {
    const page = { data: [POET], totalCount: 1, nextCursor: null, previousCursor: null };
    get.mockResolvedValue(ok(page));
    expect(await listPoets(undefined)).toEqual(page);
    expect(get).toHaveBeenCalledWith('/poets', { params: { query: {} } });
  });

  it('forwards the cursor and the era and q filters to the API request', async () => {
    get.mockResolvedValue(
      ok({ data: [POET], totalCount: 40, nextCursor: null, previousCursor: 'p' })
    );
    await listPoets('c', { era: 'jahili' as EraSlug, query: 'متنبي' });
    expect(get).toHaveBeenCalledWith('/poets', {
      params: { query: { cursor: 'c', era: ['jahili'], query: 'متنبي' } },
    });
  });

  it('returns null when a cursor leads past the last poet', async () => {
    get.mockResolvedValue(
      ok({ data: [], totalCount: 150, nextCursor: null, previousCursor: null })
    );
    expect(await listPoets('c')).toBeNull();
  });

  it('returns null when the API refuses the cursor', async () => {
    get.mockResolvedValue(failure(400));
    expect(await listPoets('bad')).toBeNull();
  });

  it('treats the first page of an empty list as a valid empty page', async () => {
    get.mockResolvedValue(ok({ data: [], totalCount: 0, nextCursor: null, previousCursor: null }));
    expect((await listPoets(undefined))?.data).toEqual([]);
  });
});

describe('listPoetSlugs', () => {
  it('maps slugs and the next cursor', async () => {
    get.mockResolvedValue(
      ok({ data: ['aBcD', 'eFgH'], totalCount: 4, nextCursor: 'n', previousCursor: null })
    );
    expect(await listPoetSlugs(undefined)).toEqual({ slugs: ['aBcD', 'eFgH'], nextCursor: 'n' });
    expect(get).toHaveBeenCalledWith('/poets/slugs', { params: { query: {} } });
    await listPoetSlugs('n');
    expect(get).toHaveBeenLastCalledWith('/poets/slugs', { params: { query: { cursor: 'n' } } });
  });

  it('returns null on a 404', async () => {
    get.mockResolvedValue(failure(404));
    expect(await listPoetSlugs('c')).toBeNull();
  });

  it('rethrows on a 500', async () => {
    get.mockResolvedValue(failure(500));
    await expect(listPoetSlugs(undefined)).rejects.toThrow();
  });
});

describe('findPoet', () => {
  it('returns the unwrapped poet on success', async () => {
    get.mockResolvedValue(okInLocale({ data: POET }, 'ar'));
    const result = await findPoet('poet-x' as PoetSlug);
    expect(result).toEqual(POET);
    expect(get).toHaveBeenCalledWith('/poets/{slug}', {
      params: { path: { slug: 'poet-x' }, query: {} },
    });
  });

  it('returns null on a 404', async () => {
    get.mockResolvedValue(failure(404));
    expect(await findPoet('missing' as PoetSlug)).toBeNull();
  });

  it('rethrows on a 500', async () => {
    get.mockResolvedValue(failure(500));
    await expect(findPoet('boom' as PoetSlug)).rejects.toThrow();
  });
});

describe('findPoetFacets', () => {
  const FACETS = {
    meters: [{ name: 'الطويل', slug: 'altawil', poemCount: 2 }],
    rhymes: [],
    themes: [],
  };

  it('sends the poet and each selected list as query params', async () => {
    get.mockResolvedValue(okInLocale({ data: FACETS }, 'ar'));
    const result = await findPoetFacets('poet-x' as PoetSlug, {
      meter: ['altawil'],
      rhyme: ['meem', 'lam'],
      theme: [],
    });
    expect(result).toEqual(FACETS);
    expect(get).toHaveBeenCalledWith('/poems/facets', {
      params: {
        query: { poet: 'poet-x', meter: ['altawil'], rhyme: ['meem', 'lam'], theme: [] },
      },
    });
  });

  it('returns null on a 404', async () => {
    get.mockResolvedValue(failure(404));
    expect(
      await findPoetFacets('missing' as PoetSlug, { meter: [], rhyme: [], theme: [] })
    ).toBeNull();
  });

  it('rethrows on a 500', async () => {
    get.mockResolvedValue(failure(500));
    await expect(
      findPoetFacets('boom' as PoetSlug, { meter: [], rhyme: [], theme: [] })
    ).rejects.toThrow();
  });
});

describe('findKeptPoetPath', () => {
  it('is null when the poet answered under the slug that was asked for', () => {
    expect(findKeptPoetPath('yoFB', { slug: 'yoFB' }, {})).toBeNull();
  });

  it('is the canonical path when the API followed a former slug to the kept poet', () => {
    expect(findKeptPoetPath('abCD', { slug: 'yoFB' }, {})).toBe('/poets/yoFB');
  });

  it('keeps the cursor the old URL asked for', () => {
    expect(findKeptPoetPath('abCD', { slug: 'yoFB' }, { cursor: 'c' })).toBe(
      '/poets/yoFB?cursor=c'
    );
  });

  it('keeps the poem filters the old URL asked for', () => {
    expect(findKeptPoetPath('abCD', { slug: 'yoFB' }, { meter: ['altawil'] })).toBe(
      '/poets/yoFB?meter=altawil'
    );
  });
});
