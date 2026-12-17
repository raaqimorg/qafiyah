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

describe('listPublishedLocales', () => {
  it('returns the published locales the site knows', async () => {
    const { listPublishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }, { locale: 'fr' }] }));
    expect(await listPublishedLocales()).toEqual(['en']);
  });

  it('returns nothing and reports a server failure', async () => {
    const { listPublishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    expect(await listPublishedLocales()).toEqual([]);
    expect(reportError).toHaveBeenCalledOnce();
  });

  it('asks the API once while the list is fresh', async () => {
    const { listPublishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await listPublishedLocales();
    vi.advanceTimersByTime(4 * 60 * 1000);
    await listPublishedLocales();
    expect(get).toHaveBeenCalledOnce();
  });

  it('asks the API again once the list is five minutes old', async () => {
    const { listPublishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await listPublishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    await listPublishedLocales();
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('a failed fetch', () => {
  it('waits a minute before it asks the API again', async () => {
    const { findPublishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    await findPublishedLocales();
    vi.advanceTimersByTime(59 * 1000);
    expect(await findPublishedLocales()).toBeNull();
    expect(get).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    expect(await findPublishedLocales()).toEqual(['en']);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good list while it waits', async () => {
    const { findPublishedLocales } = await freshModule();
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }] }));
    await findPublishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    get.mockResolvedValue(failure(503));
    expect(await findPublishedLocales()).toEqual(['en']);
    expect(await findPublishedLocales()).toEqual(['en']);
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe('findPublishedLocales', () => {
  it('returns null when the API fails and no list was ever loaded', async () => {
    const { findPublishedLocales } = await freshModule();
    get.mockResolvedValue(failure(503));
    expect(await findPublishedLocales()).toBeNull();
  });

  it('keeps the last list when a later call fails', async () => {
    const { findPublishedLocales } = await freshModule();
    get.mockResolvedValueOnce(ok({ data: [{ locale: 'en' }] }));
    await findPublishedLocales();
    vi.advanceTimersByTime(5 * 60 * 1000);
    get.mockResolvedValueOnce(failure(503));
    expect(await findPublishedLocales()).toEqual(['en']);
  });
});
