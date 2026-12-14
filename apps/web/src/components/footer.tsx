import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Locale } from '@qafiyah/config';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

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
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-xxs text-text-muted in-data-[in-app-browser=x]:pb-14 xxs:text-micro md:text-caption xl:text-body',
          className
        )}
      >
        <nav aria-label={footer.label} className="flex flex-wrap items-center md:gap-1">
          <a
            href={xProfileUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(FOOTER_LINK, '-ms-2 sm:-ms-3')}
          >
            {footer.x}
          </a>
          <Separator />
          <a href={githubUrl()} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK}>
            {footer.github}
          </a>
          <Separator />
          <a href={localized(locale, '/about')} className={FOOTER_LINK}>
            {footer.about}
          </a>
          <Separator />
          <a href={localized(locale, '/sponsorship')} className={FOOTER_LINK}>
            {footer.sponsorship}
          </a>
          <Separator />
          <a href={localized(locale, '/developers')} className={FOOTER_LINK}>
            {footer.developers}
          </a>
        </nav>
        <RandomPoemButton locale={locale} />
      </footer>
    </IslandErrorBoundary>
  );
}
