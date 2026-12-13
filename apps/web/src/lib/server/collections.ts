import { localeQuery } from '@/lib/i18n/page';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { apiServer } from './client';
import { getInLanguageOrNull, unwrap } from './unwrap';

import type { Ok } from './types';
import type { CollectionSlug } from '@/lib/api/brands';

export type Collection = Ok<'/collections/{slug}'>['data'];

export const allCollections = (
  locale: Locale = DEFAULT_LOCALE
): Promise<Ok<'/collections'>['data']> =>
  unwrap(() => apiServer.GET('/collections', { params: { query: localeQuery(locale) } }));

export const getCollection = (
  slug: CollectionSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<Collection | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/collections/{slug}', { params: { path: { slug }, query: localeQuery(locale) } })
  );
