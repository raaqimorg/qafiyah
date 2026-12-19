import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));

import { apiServer } from '@/lib/server/client';

import { getSearchFilterOptions } from './search-filter-options';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const row = (slug: string, name: string, poemCount: number) => ({ slug, name, poemCount });

const LISTS: Readonly<Record<string, readonly ReturnType<typeof row>[]>> = {
  '/eras': [row('jahili', 'جاهلي', 5)],
  '/meters': [row('alrajz', 'الرجز', 10), row('altawil', 'الطويل', 5)],
  '/rhymes': [row('meem', 'ميم', 3)],
  '/themes': [row('alnasib', 'النسيب', 2)],
  '/poem-types': [row('amudi', 'عمودي', 8), row('hurr', 'حر', 4)],
  '/collections': [row('almuallaqat', 'المعلقات', 10)],
};

function answer(failing?: string) {
  get.mockImplementation((path: string) =>
    path === failing
      ? { error: { status: 500 }, response: new Response(null, { status: 500 }) }
      : { data: { data: LISTS[path] }, response: new Response(null, { status: 200 }) }
  );
}

const FRESH_MILLISECONDS = 5 * 60 * 1000;
let clock = 0;

describe('getSearchFilterOptions', () => {
  beforeEach(() => {
    get.mockReset();
    answer();
    clock += 2 * FRESH_MILLISECONDS;
    vi.spyOn(Date, 'now').mockReturnValue(clock);
  });

  it('turns each taxonomy list into select options with their poem counts', async () => {
    const options = (await getSearchFilterOptions('ar'))._unsafeUnwrap();
    expect(options.eras).toEqual([{ value: 'jahili', label: 'جاهلي', poemCount: 5 }]);
    expect(options.collections).toEqual([
      { value: 'almuallaqat', label: 'المعلقات', poemCount: 10 },
    ]);
    expect(options.poemTypes).toEqual([
      { value: 'amudi', label: 'عمودي', poemCount: 8 },
      { value: 'hurr', label: 'حر', poemCount: 4 },
    ]);
  });

  it('orders the meters classically, the way the filter shows them', async () => {
    const options = (await getSearchFilterOptions('ar'))._unsafeUnwrap();
    expect(options.meters.map((option) => option.value)).toEqual(['altawil', 'alrajz']);
  });

  it('keeps the lists of a locale for five minutes', async () => {
    await getSearchFilterOptions('ar');
    vi.spyOn(Date, 'now').mockReturnValue(clock + FRESH_MILLISECONDS - 1);
    get.mockClear();
    expect((await getSearchFilterOptions('ar')).isOk()).toBe(true);
    expect(get).not.toHaveBeenCalled();
    vi.spyOn(Date, 'now').mockReturnValue(clock + FRESH_MILLISECONDS);
    await getSearchFilterOptions('ar');
    expect(get).toHaveBeenCalledTimes(6);
  });

  it('fails as a whole when one list cannot be fetched, so the page can skip caching', async () => {
    answer('/themes');
    expect((await getSearchFilterOptions('ar')).isErr()).toBe(true);
  });
});
