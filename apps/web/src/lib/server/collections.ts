import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { getInLanguageOrNull, unwrap } from './call-api';
import { apiServer } from './client';

import type { Ok } from './types';
import type { CollectionSlug } from '@/lib/api/brands';

export type Collection = Ok<'/collections/{slug}'>['data'];

export const allCollections = (
  locale: Locale = DEFAULT_LOCALE
): Promise<Ok<'/collections'>['data']> =>
  unwrap(() => apiServer.GET('/collections', { params: { query: localeParam(locale) } }));

export const getCollection = (
  slug: CollectionSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<Collection | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/collections/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
