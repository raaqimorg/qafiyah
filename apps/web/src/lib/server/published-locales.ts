import {
  knownTranslatedLocales,
  TRANSLATED_LOCALES,
  type TranslatedLocale,
} from '@/lib/i18n/locales';
import { reportError } from '@/lib/observability/report-error';

import { callApi } from './call-api';
import { apiServer } from './client';

const FRESH_MS = 5 * 60 * 1000;
const RETRY_MS = 60 * 1000;

let lastKnown: { readonly locales: readonly TranslatedLocale[]; readonly at: number } | undefined;
let failedAt: number | undefined;

export async function findPublishedLocales(): Promise<readonly TranslatedLocale[] | null> {
  if (TRANSLATED_LOCALES.length === 0) return [];
  if (lastKnown !== undefined && Date.now() - lastKnown.at < FRESH_MS) return lastKnown.locales;
  if (failedAt !== undefined && Date.now() - failedAt < RETRY_MS) return lastKnown?.locales ?? null;
  const result = await callApi(() => apiServer.GET('/locales'));
  if (result.data === undefined) {
    failedAt = Date.now();
    reportError('published locales failed', result.error, {
      feature: 'translations',
      tags: { surface: 'server' },
    });
    return lastKnown?.locales ?? null;
  }
  failedAt = undefined;
  lastKnown = {
    locales: knownTranslatedLocales(result.data.data.map((entry) => entry.locale)),
    at: Date.now(),
  };
  return lastKnown.locales;
}

export async function listPublishedLocales(): Promise<readonly TranslatedLocale[]> {
  return (await findPublishedLocales()) ?? [];
}
