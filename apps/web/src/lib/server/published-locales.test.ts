import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { reportError } from '@/lib/observability/report-error';
import { apiServer } from '@/lib/server/client';
import { failure, ok } from '@/test/api-results';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

async function freshModule() {
  vi.resetModules();
  return await import('./published-locales');
}

beforeEach(() => {
  get.mockReset();
  vi.mocked(reportError).mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('publishedLocales', () => {
  it('returns the published locales the site knows', async () => {
    const { publishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }, { locale: 'fr' }] }));
    expect(await publishedLocales()).toEqual(['en']);
  });

  it('returns nothing and reports a server failure', async () => {
    const { publishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    expect(await publishedLocales()).toEqual([]);
    expect(reportError).toHaveBeenCalledOnce();
  });

  it('asks the API once while the list is fresh', async () => {
    const { publishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await publishedLocales();
    vi.advanceTimersByTime(4 * 60 * 1000);
    await publishedLocales();
    expect(get).toHaveBeenCalledOnce();
  });

  it('asks the API again once the list is five minutes old', async () => {
    const { publishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await publishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    await publishedLocales();
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('a failed fetch', () => {
  it('waits a minute before it asks the API again', async () => {
    const { loadPublishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    await loadPublishedLocales();
    vi.advanceTimersByTime(59 * 1000);
    expect(await loadPublishedLocales()).toBeNull();
    expect(get).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    expect(await loadPublishedLocales()).toEqual(['en']);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good list while it waits', async () => {
    const { loadPublishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await loadPublishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    get.mockResolvedValue(failure(503));
    expect(await loadPublishedLocales()).toEqual(['en']);
    expect(await loadPublishedLocales()).toEqual(['en']);
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('loadPublishedLocales', () => {
  it('returns null when the API fails and no list was ever loaded', async () => {
    const { loadPublishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    expect(await loadPublishedLocales()).toBeNull();
  });

  it('keeps the last list when a later call fails', async () => {
    const { loadPublishedLocales } = await freshModule();
    get.mockResolvedValueOnce(ok({ data: [{ locale: 'en' }] }));
    await loadPublishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    get.mockResolvedValueOnce(failure(503));
    expect(await loadPublishedLocales()).toEqual(['en']);
  });
});
