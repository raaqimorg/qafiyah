import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  apiServer: { GET: vi.fn() },
}));

import { failure, ok } from '@/test/api-results';

import { apiServer } from './client';
import { listFeelings, listFeelingVerses } from './feelings';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const FEELING = { name: 'الحزن', slug: 'alhuzn', wheelName: 'Sad', verseCount: 1 };

beforeEach(() => {
  get.mockReset();
});

describe('listFeelings', () => {
  it('returns the list data', async () => {
    get.mockResolvedValue(ok({ data: [FEELING] }));
    expect(await listFeelings()).toEqual([FEELING]);
    expect(get).toHaveBeenCalledWith('/feelings', { params: { query: {} } });
  });

  it('asks for the English names on an English page', async () => {
    get.mockResolvedValue(ok({ data: [FEELING] }));
    await listFeelings('en');
    expect(get).toHaveBeenCalledWith('/feelings', { params: { query: { locale: 'en' } } });
  });
});

describe('listFeelingVerses', () => {
  it('asks for the page of the feeling', async () => {
    const page = { data: [], totalCount: 0, nextCursor: null, previousCursor: null };
    get.mockResolvedValue(ok(page));
    expect(await listFeelingVerses('alhuzn', undefined)).toEqual(page);
    expect(get).toHaveBeenCalledWith('/feelings/{slug}/verses', {
      params: { path: { slug: 'alhuzn' }, query: {} },
    });
    await listFeelingVerses('alhuzn', 'c');
    expect(get).toHaveBeenLastCalledWith('/feelings/{slug}/verses', {
      params: { path: { slug: 'alhuzn' }, query: { cursor: 'c' } },
    });
  });

  it('returns null on a 404, on a refused cursor, and past the last verse', async () => {
    get.mockResolvedValue(failure(404));
    expect(await listFeelingVerses('alnothing', undefined)).toBeNull();
    get.mockResolvedValue(failure(400));
    expect(await listFeelingVerses('alhuzn', 'bad')).toBeNull();
    get.mockResolvedValue(ok({ data: [], totalCount: 40, nextCursor: null, previousCursor: null }));
    expect(await listFeelingVerses('alhuzn', 'c')).toBeNull();
  });

  it('rethrows on a 500', async () => {
    get.mockResolvedValue(failure(500));
    await expect(listFeelingVerses('alhuzn', undefined)).rejects.toThrow();
  });
});
