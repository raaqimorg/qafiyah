import { localized } from '@/lib/i18n/page';
import { poemUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

type AdjacentPoemRef = {
  readonly title: string;
  readonly slug: string;
};

type AdjacentPoemsSource = {
  readonly prev?: AdjacentPoemRef | undefined;
  readonly next?: AdjacentPoemRef | undefined;
};

export type AdjacentPoemsView = {
  readonly prevHref: string | undefined;
  readonly prevTitle: string | undefined;
  readonly nextHref: string | undefined;
  readonly nextTitle: string | undefined;
  readonly hidden: boolean;
};

export function deriveAdjacentPoems(
  poem: AdjacentPoemsSource,
  locale: Locale = DEFAULT_LOCALE
): AdjacentPoemsView {
  return {
    prevHref: poem.prev ? localized(locale, poemUrl(poem.prev.slug)) : undefined,
    prevTitle: poem.prev?.title,
    nextHref: poem.next ? localized(locale, poemUrl(poem.next.slug)) : undefined,
    nextTitle: poem.next?.title,
    hidden: poem.prev === undefined && poem.next === undefined,
  };
}
