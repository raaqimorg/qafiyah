import { apiServer } from '../client';
import { getOrNull, unwrap } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TermKind = 'eras' | 'meters' | 'rhymes' | 'themes' | 'collections' | 'poem-types';
export type TranslatedTerm = Ok<'/translations/{locale}/terms/{kind}/{slug}'>['data'];

export const translatedTerms = (
  locale: TranslatedLocale,
  kind: TermKind
): Promise<readonly TranslatedTerm[]> =>
  unwrap(() =>
    apiServer.GET('/translations/{locale}/terms/{kind}', { params: { path: { locale, kind } } })
  );

export const translatedTerm = (
  locale: TranslatedLocale,
  kind: TermKind,
  slug: string
): Promise<TranslatedTerm | null> =>
  getOrNull(() =>
    apiServer.GET('/translations/{locale}/terms/{kind}/{slug}', {
      params: { path: { locale, kind, slug } },
    })
  );
