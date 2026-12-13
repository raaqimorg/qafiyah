import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { reportError } from '@/lib/observability/report-error';
import { apiServer } from '@/lib/server/client';
import { failure, ok } from '@/test/api-results';

import { publishedLocales } from './published-locales';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  get.mockReset();
  vi.mocked(reportError).mockReset();
});

describe('publishedLocales', () => {
  it('returns the published locales the site knows', async () => {
    get.mockResolvedValue(ok({ data: [{ locale: 'en' }, { locale: 'fr' }] }));
    expect(await publishedLocales()).toEqual(['en']);
  });

  it('returns nothing and reports a server failure', async () => {
    get.mockResolvedValue(failure(503));
    expect(await publishedLocales()).toEqual([]);
    expect(reportError).toHaveBeenCalledOnce();
  });
});
