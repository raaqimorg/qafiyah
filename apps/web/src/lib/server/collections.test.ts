import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CollectionSlug } from '@/lib/api/brands';

vi.mock('./client', () => ({
  apiServer: { GET: vi.fn() },
}));

import { failure, ok, okInLocale } from '@/test/api-results';

import { apiServer } from './client';
import { listCollections, findCollection } from './collections';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const COLLECTION = { name: 'المعلقات', slug: 'almuallaqat' as CollectionSlug, poemCount: 10 };

beforeEach(() => {
  get.mockReset();
});

describe('listCollections', () => {
  it('returns the list data', async () => {
    get.mockResolvedValue(ok({ data: [COLLECTION] }));
    const collections = await listCollections();
    expect(collections).toHaveLength(1);
    expect(collections[0]?.name).toBe('المعلقات');
    expect(get).toHaveBeenCalledWith('/collections', { params: { query: {} } });
  });
});

describe('findCollection', () => {
  it('returns the unwrapped collection on success', async () => {
    get.mockResolvedValue(okInLocale({ data: COLLECTION }, 'ar'));
    const collection = await findCollection('almuallaqat' as CollectionSlug);
    expect(collection).toEqual(COLLECTION);
    expect(get).toHaveBeenCalledWith('/collections/{slug}', {
      params: { path: { slug: 'almuallaqat' }, query: {} },
    });
  });

  it('returns null on a 404', async () => {
    get.mockResolvedValue(failure(404));
    expect(await findCollection('missing' as CollectionSlug)).toBeNull();
  });
});
