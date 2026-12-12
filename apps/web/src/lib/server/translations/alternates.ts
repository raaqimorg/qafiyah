import { TRANSLATED_LOCALES } from '@/lib/i18n/locales';
import { reportError } from '@/lib/observability/report-error';

import { isNotFoundStatus } from '../api-error';
import { apiServer } from '../client';
import { safeCall } from '../unwrap';

import type { Ok } from '../types';

export type PageKind =
  | 'poems'
  | 'poets'
  | 'meters'
  | 'rhymes'
  | 'themes'
  | 'collections'
  | 'feelings'
  | 'words';
export type LocaleCounts = Ok<'/translations'>['data'][number];

function strings(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export async function arabicAlternates(kind: PageKind, slug: string): Promise<readonly string[]> {
  if (TRANSLATED_LOCALES.length === 0) return [];
  const result = await safeCall(() =>
    apiServer.GET('/translations/alternates/{kind}/{slug}', { params: { path: { kind, slug } } })
  );
  if (result.data === undefined) {
    if (!isNotFoundStatus(result.status)) {
      reportError('translation alternates failed', result.error, {
        feature: 'translations',
        tags: { surface: 'server' },
      });
    }
    return [];
  }
  return strings(result.data.data.locales);
}

export async function translationCounts(): Promise<readonly LocaleCounts[]> {
  if (TRANSLATED_LOCALES.length === 0) return [];
  const result = await safeCall(() => apiServer.GET('/translations'));
  if (result.data === undefined) {
    reportError('translation counts failed', result.error, {
      feature: 'translations',
      tags: { surface: 'server' },
    });
    return [];
  }
  return Array.isArray(result.data.data) ? result.data.data : [];
}

export function localesWith(counts: readonly LocaleCounts[], kind: PageKind): readonly string[] {
  return counts.filter((entry) => entry.counts[kind] > 0).map((entry) => entry.locale);
}
