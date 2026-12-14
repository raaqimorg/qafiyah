import { useMessages } from '@/lib/i18n/messages-context';

import type { PaginationView } from '@/lib/pagination';
import type { Locale } from '@qafiyah/config';
import type React from 'react';

type Props = PaginationView & {
  readonly onLinkClick?: ((event: React.MouseEvent<HTMLAnchorElement>) => void) | undefined;
  readonly locale?: Locale | undefined;
};

const linkClass =
  'inline-flex min-h-control-md items-center rounded-md border border-border px-3 py-2 text-text-muted focus-ring transition-colors hover:bg-surface-hover';
const disabledClass =
  'inline-flex min-h-control-md cursor-not-allowed items-center rounded-md border border-border px-3 py-2 text-text-subtle';

export function Pagination({ nextUrl, prevUrl, onLinkClick, locale }: Props) {
  const { chrome } = useMessages(locale);
  if (nextUrl === undefined && prevUrl === undefined) return null;
  return (
    <nav
      className="mt-8 flex w-full flex-row-reverse items-center justify-between gap-4 text-base md:text-lg"
      aria-label={chrome.pagination}
    >
      {nextUrl === undefined ? (
        <span className={disabledClass} aria-disabled="true">
          {chrome.nextPage}
        </span>
      ) : (
        <a href={nextUrl} rel="next" className={linkClass} onClick={onLinkClick}>
          {chrome.nextPage}
        </a>
      )}
      {prevUrl === undefined ? (
        <span className={disabledClass} aria-disabled="true">
          {chrome.previousPage}
        </span>
      ) : (
        <a href={prevUrl} rel="prev" className={linkClass} onClick={onLinkClick}>
          {chrome.previousPage}
        </a>
      )}
    </nav>
  );
}
