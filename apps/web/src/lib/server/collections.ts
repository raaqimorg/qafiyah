import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { getInLanguageOrNull, unwrap } from './call-api';
import { apiServer } from './client';

import type { CollectionSlug } from '@/lib/api/brands';
import type { TermStats } from '@/lib/api/schema-types';

export const allCollections = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/collections', { params: { query: localeParam(locale) } }));

export const getCollection = (
  slug: CollectionSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/collections/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
