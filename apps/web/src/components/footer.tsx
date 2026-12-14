import { localized, messagesFor } from '@/lib/i18n/page';
import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Locale } from '@qafiyah/config';

function Separator({ className }: { readonly className?: string }) {
  return (
    <span className={cn('text-text-subtle', className)} aria-hidden="true">
      •
    </span>
  );
}

export function Footer({
  className,
  locale = 'ar',
}: {
  className?: string;
  locale?: Locale | undefined;
}) {
  const footer = messagesFor(locale).chrome.footer;
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-xs text-text-muted in-data-[in-app-browser=x]:pb-14 xxs:text-sm md:text-base xl:text-lg',
          className
        )}
      >
        <nav aria-label={footer.label} className="flex flex-wrap items-center md:gap-1">
          <a
            href={xProfileUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="-ms-2 inline-flex min-h-control-md min-w-control-md items-center justify-center rounded-md px-2 focus-ring transition-colors hover:text-text sm:-ms-3 sm:px-3"
          >
            {footer.x}
          </a>
          <Separator />
          <a
            href={githubUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-control-md min-w-control-md items-center justify-center rounded-md px-2 focus-ring transition-colors hover:text-text sm:px-3"
          >
            {footer.github}
          </a>
          <Separator />
          <a
            href={localized(locale, '/about')}
            className="inline-flex min-h-control-md min-w-control-md items-center justify-center rounded-md px-2 focus-ring transition-colors hover:text-text sm:px-3"
          >
            {footer.about}
          </a>
          <Separator />
          <a
            href={localized(locale, '/sponsorship')}
            className="inline-flex min-h-control-md min-w-control-md items-center justify-center rounded-md px-2 focus-ring transition-colors hover:text-text sm:px-3"
          >
            {footer.sponsorship}
          </a>
          <Separator />
          <a
            href={localized(locale, '/developers')}
            className="inline-flex min-h-control-md min-w-control-md items-center justify-center rounded-md px-2 focus-ring transition-colors hover:text-text sm:px-3"
          >
            {footer.developers}
          </a>
        </nav>
        <RandomPoemButton locale={locale} />
      </footer>
    </IslandErrorBoundary>
  );
}
