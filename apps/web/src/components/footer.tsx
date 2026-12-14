import { ChevronDown } from 'lucide-react';

import { Icon } from '@/components/ui/icon';
import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Locale } from '@qafiyah/config';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

type FooterLink = { readonly href: string; readonly name: string; readonly external: boolean };

function footerLinks(locale: Locale): readonly FooterLink[] {
  const footer = messagesFor(locale).chrome.footer;
  return [
    { href: xProfileUrl(), name: footer.x, external: true },
    { href: githubUrl(), name: footer.github, external: true },
    { href: localized(locale, '/about'), name: footer.about, external: false },
    { href: localized(locale, '/sponsorship'), name: footer.sponsorship, external: false },
    { href: localized(locale, '/developers'), name: footer.developers, external: false },
  ];
}

function LinkAnchor({
  link,
  className,
}: {
  readonly link: FooterLink;
  readonly className: string;
}) {
  return (
    <a
      href={link.href}
      target={link.external ? '_blank' : undefined}
      rel={link.external ? 'noopener noreferrer' : undefined}
      className={className}
    >
      {link.name}
    </a>
  );
}

function Separator() {
  return (
    <span className="text-text-subtle" aria-hidden="true">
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
  const links = footerLinks(locale);
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-start justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 sm:items-center sm:text-micro md:text-caption xl:text-body',
          className
        )}
      >
        <nav aria-label={footer.label} className="sm:hidden">
          <details className="group">
            <summary
              className={cn(
                FOOTER_LINK,
                '-ms-2 cursor-pointer list-none gap-1 [&::-webkit-details-marker]:hidden'
              )}
            >
              {footer.links}
              <Icon
                icon={ChevronDown}
                size="sm"
                className="group-open:rotate-180 motion-safe:transition-transform"
              />
            </summary>
            <ul className="flex flex-col pb-2">
              {links.map((link) => (
                <li key={link.href}>
                  <LinkAnchor link={link} className={cn(FOOTER_LINK, '-ms-2 justify-start')} />
                </li>
              ))}
            </ul>
          </details>
        </nav>
        <nav aria-label={footer.label} className="hidden flex-wrap items-center sm:flex md:gap-1">
          {links.map((link, index) => (
            <span key={link.href} className="contents">
              {index > 0 && <Separator />}
              <LinkAnchor link={link} className={cn(FOOTER_LINK, index === 0 && 'sm:-ms-3')} />
            </span>
          ))}
        </nav>
        <RandomPoemButton locale={locale} />
      </footer>
    </IslandErrorBoundary>
  );
}
