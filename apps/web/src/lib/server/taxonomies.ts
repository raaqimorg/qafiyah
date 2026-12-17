import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { getInLanguageOrNull, unwrap } from './call-api';
import { apiServer } from './client';

import type { MeterSlug, RhymeSlug, ThemeSlug } from '@/lib/api/brands';
import type { TermStats } from '@/lib/api/schema-types';

const inLocale = (locale: Locale) => ({ params: { query: localeParam(locale) } });

export const allEras = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/eras', inLocale(locale)));
export const allMeters = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/meters', inLocale(locale)));
export const allRhymes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/rhymes', inLocale(locale)));
export const allThemes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/themes', inLocale(locale)));
export const allPoemTypes = (locale: Locale = DEFAULT_LOCALE): Promise<readonly TermStats[]> =>
  unwrap(() => apiServer.GET('/poem-types', inLocale(locale)));

export const getMeter = (
  slug: MeterSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/meters/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
export const getRhyme = (
  slug: RhymeSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/rhymes/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
export const getTheme = (
  slug: ThemeSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<TermStats | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/themes/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );
