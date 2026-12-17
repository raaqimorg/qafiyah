import { pathForLocale } from '@/lib/i18n/locales';
import { poemUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

type PoemRef = {
  readonly title: string;
  readonly slug: string;
};

type PreviousNextSource = {
  readonly previousPoem?: PoemRef | undefined;
  readonly nextPoem?: PoemRef | undefined;
};

export type PreviousNextPoems = {
  readonly previousHref: string | undefined;
  readonly previousTitle: string | undefined;
  readonly nextHref: string | undefined;
  readonly nextTitle: string | undefined;
  readonly isEmpty: boolean;
};

export function derivePreviousNextPoems(
  poem: PreviousNextSource,
  locale: Locale = DEFAULT_LOCALE
): PreviousNextPoems {
  return {
    previousHref: poem.previousPoem
      ? pathForLocale(locale, poemUrl(poem.previousPoem.slug))
      : undefined,
    previousTitle: poem.previousPoem?.title,
    nextHref: poem.nextPoem ? pathForLocale(locale, poemUrl(poem.nextPoem.slug)) : undefined,
    nextTitle: poem.nextPoem?.title,
    isEmpty: poem.previousPoem === undefined && poem.nextPoem === undefined,
  };
}
