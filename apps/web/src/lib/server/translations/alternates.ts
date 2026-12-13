import {
  knownTranslatedLocales,
  TRANSLATED_LOCALES,
  type TranslatedLocale,
} from '@/lib/i18n/locales';
import { reportError } from '@/lib/observability/report-error';

import { apiServer } from '../client';
import { safeCall } from '../unwrap';

export async function publishedLocales(): Promise<readonly TranslatedLocale[]> {
  if (TRANSLATED_LOCALES.length === 0) return [];
  const result = await safeCall(() => apiServer.GET('/locales'));
  if (result.data === undefined) {
    reportError('published locales failed', result.error, {
      feature: 'translations',
      tags: { surface: 'server' },
    });
    return [];
  }
  return knownTranslatedLocales(result.data.data.map((entry) => entry.locale));
}
