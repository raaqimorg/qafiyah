import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { reportError } from '@/lib/observability/report-error';
import { apiServer } from '@/lib/server/client';
import { failure, ok } from '@/test/api-results';

import { arabicAlternates, translationCounts } from './alternates';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  get.mockReset();
  vi.mocked(reportError).mockReset();
});

describe('arabicAlternates', () => {
  it('returns the locales of a translated page', async () => {
    get.mockResolvedValue(ok({ data: { locales: ['en'] } }));
    expect(await arabicAlternates('poems', 'rHUD')).toEqual(['en']);
  });

  it.each([400, 404])('returns nothing and reports nothing on a %i', async (status) => {
    get.mockResolvedValue(failure(status));
    expect(await arabicAlternates('poets', 'الفرزدق')).toEqual([]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('returns nothing and reports a server failure', async () => {
    get.mockResolvedValue(failure(500));
    expect(await arabicAlternates('poems', 'rHUD')).toEqual([]);
    expect(reportError).toHaveBeenCalledOnce();
  });
});

describe('translationCounts', () => {
  it('returns nothing and reports a server failure', async () => {
    get.mockResolvedValue(failure(503));
    expect(await translationCounts()).toEqual([]);
    expect(reportError).toHaveBeenCalledOnce();
  });
});
