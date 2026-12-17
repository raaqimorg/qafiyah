import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  apiServer: { GET: vi.fn() },
}));

import { failure, ok, okInLocale } from '@/test/api-results';

import { apiServer } from './client';
import {
  listWordEndings,
  findWordEnding,
  listWordEndingSlugs,
  listWordEndingWords,
} from './word-endings';

import type { WordEndingSlug } from '@/lib/api/brands';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const ENDING = { ending: 'ا', slug: 'zHmY', wordCount: 12 };
const DETAIL = { ...ENDING, shorter: [], longer: [] };

beforeEach(() => {
  get.mockReset();
});

describe('listWordEndings', () => {
  it('returns the list', async () => {
    get.mockResolvedValue(ok({ data: [ENDING] }));
    expect(await listWordEndings()).toEqual([ENDING]);
    expect(get).toHaveBeenCalledWith('/word-endings', { params: { query: {} } });
  });
});

describe('listWordEndingSlugs', () => {
  it('returns every slug', async () => {
    get.mockResolvedValue(ok({ data: [{ slug: 'zHmY' }, { slug: 'AbCd' }] }));
    expect(await listWordEndingSlugs()).toEqual(['zHmY', 'AbCd']);
    expect(get).toHaveBeenCalledWith('/word-endings/slugs');
  });
});

describe('findWordEnding', () => {
  it('returns the ending of a slug', async () => {
    get.mockResolvedValue(okInLocale({ data: DETAIL }, 'ar'));
    expect(await findWordEnding('zHmY' as WordEndingSlug)).toEqual(DETAIL);
    expect(get).toHaveBeenCalledWith('/word-endings/{slug}', {
      params: { path: { slug: 'zHmY' }, query: {} },
    });
  });

  it('returns null when the API answers an English request in Arabic', async () => {
    get.mockResolvedValue(okInLocale({ data: DETAIL }, 'ar'));
    expect(await findWordEnding('zHmY' as WordEndingSlug, 'en')).toBeNull();
  });

  it('returns the English ending when the API answers in English', async () => {
    get.mockResolvedValue(okInLocale({ data: DETAIL }, 'en'));
    expect(await findWordEnding('zHmY' as WordEndingSlug, 'en')).toEqual(DETAIL);
  });

  it('returns null on a 404 and throws on a 500', async () => {
    get.mockResolvedValue(failure(404));
    expect(await findWordEnding('ZzZz' as WordEndingSlug)).toBeNull();
    get.mockResolvedValue(failure(500));
    await expect(findWordEnding('zHmY' as WordEndingSlug)).rejects.toThrow();
  });
});

describe('listWordEndingWords', () => {
  it('asks for the page of the ending', async () => {
    const page = { data: [], totalCount: 0, nextCursor: null, previousCursor: null };
    get.mockResolvedValue(ok(page));
    expect(await listWordEndingWords('zHmY' as WordEndingSlug, undefined)).toEqual(page);
    expect(get).toHaveBeenCalledWith('/word-endings/{slug}/words', {
      params: { path: { slug: 'zHmY' }, query: {} },
    });
    await listWordEndingWords('zHmY' as WordEndingSlug, 'c');
    expect(get).toHaveBeenLastCalledWith('/word-endings/{slug}/words', {
      params: { path: { slug: 'zHmY' }, query: { cursor: 'c' } },
    });
    await listWordEndingWords('zHmY' as WordEndingSlug, 'c', 'en');
    expect(get).toHaveBeenLastCalledWith('/word-endings/{slug}/words', {
      params: { path: { slug: 'zHmY' }, query: { locale: 'en', cursor: 'c' } },
    });
  });

  it('returns null on a 404 and past the last word', async () => {
    get.mockResolvedValue(failure(404));
    expect(await listWordEndingWords('ZzZz' as WordEndingSlug, undefined)).toBeNull();
    get.mockResolvedValue(ok({ data: [], totalCount: 40, nextCursor: null, previousCursor: null }));
    expect(await listWordEndingWords('zHmY' as WordEndingSlug, 'c')).toBeNull();
  });
});
