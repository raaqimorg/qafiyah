import { localized } from '@/lib/i18n/page';
import { poemUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

type AdjacentPoemRef = {
  readonly title: string;
  readonly slug: string;
};

type AdjacentPoemsSource = {
  readonly previousPoem?: AdjacentPoemRef | undefined;
  readonly nextPoem?: AdjacentPoemRef | undefined;
};

export type AdjacentPoemsView = {
  readonly previousHref: string | undefined;
  readonly previousTitle: string | undefined;
  readonly nextHref: string | undefined;
  readonly nextTitle: string | undefined;
  readonly hidden: boolean;
};

export function deriveAdjacentPoems(
  poem: AdjacentPoemsSource,
  locale: Locale = DEFAULT_LOCALE
): AdjacentPoemsView {
  return {
    previousHref: poem.previousPoem
      ? localized(locale, poemUrl(poem.previousPoem.slug))
      : undefined,
    previousTitle: poem.previousPoem?.title,
    nextHref: poem.nextPoem ? localized(locale, poemUrl(poem.nextPoem.slug)) : undefined,
    nextTitle: poem.nextPoem?.title,
    hidden: poem.previousPoem === undefined && poem.nextPoem === undefined,
  };
}
