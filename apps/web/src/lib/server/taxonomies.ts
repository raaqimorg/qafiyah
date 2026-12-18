import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { findInLocale, unwrap } from './call-api';
import { apiServer } from './client';

import type { EraSlug, MeterSlug, RhymeSlug, ThemeSlug } from '@/lib/api/brands';
import type { TermStats } from '@/lib/api/schema-types';

const inLocale = (locale: Locale) => ({ params: { query: localeParam(locale) } });

export const listEras = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/eras', inLocale(locale)));
export const listMeters = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/meters', inLocale(locale)));
export const listRhymes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/rhymes', inLocale(locale)));
export const listThemes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/themes', inLocale(locale)));
export const listPoemTypes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/poem-types', inLocale(locale)));

export const findEra = (
  slug: EraSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/eras/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
export const findMeter = (
  slug: MeterSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/meters/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
export const findRhyme = (
  slug: RhymeSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/rhymes/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
export const findTheme = (
  slug: ThemeSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/themes/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
