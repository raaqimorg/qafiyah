import { ChevronDown, SunMoon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { NEW_TAB_LINK, NewTabIcon } from '@/components/ui/new-tab';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { toggleTheme } from '@/lib/settings/theme-actions';
import { githubUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Locale } from '@qafiyah/config';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

type FooterLink = { readonly href: string; readonly name: string; readonly external: boolean };

export function footerLinks(locale: Locale): readonly FooterLink[] {
  const footer = messagesFor(locale).chrome.footer;
  return [
    { href: xProfileUrl(), name: footer.x, external: true },
    { href: githubUrl(), name: footer.github, external: true },
    { href: localized(locale, '/about'), name: footer.about, external: false },
    { href: localized(locale, '/sponsorship'), name: footer.sponsorship, external: false },
    { href: localized(locale, '/developers'), name: footer.developers, external: false },
    { href: localized(locale, '/privacy'), name: footer.privacy, external: false },
    { href: localized(locale, '/terms'), name: footer.terms, external: false },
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
    <a href={link.href} {...(link.external ? NEW_TAB_LINK : {})} className={className}>
      {link.name}
      {link.external && <NewTabIcon />}
    </a>
  );
}

export function FooterLinkList({ links }: { readonly links: readonly FooterLink[] }) {
  return (
    <ul>
      {links.map((link) => (
        <li key={link.href}>
          <LinkAnchor
            link={link}
            className={cn(
              FOOTER_LINK,
              'flex w-full justify-start rounded-sm px-3 hover:bg-surface-hover active:bg-surface-pressed'
            )}
          />
        </li>
      ))}
    </ul>
  );
}

function LinksMenu({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly FooterLink[];
}) {
  return (
    <Popover>
      <PopoverTrigger className={cn(FOOTER_LINK, 'group -ms-2 gap-1')}>
        {label}
        <Icon
          icon={ChevronDown}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        aria-label={label}
        className="w-44 max-w-(--radix-popover-content-available-width) p-1"
      >
        <FooterLinkList links={links} />
      </PopoverContent>
    </Popover>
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
  const messages = messagesFor(locale);
  const footer = messages.chrome.footer;
  const links = footerLinks(locale);
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 xl:text-body',
          className
        )}
      >
        <nav aria-label={footer.label} className="lg:hidden">
          <LinksMenu label={footer.links} links={links} />
        </nav>
        <nav aria-label={footer.label} className="hidden flex-wrap items-center gap-1 lg:flex">
          {links.map((link, index) => (
            <span key={link.href} className="contents">
              {index > 0 && <Separator />}
              <LinkAnchor link={link} className={cn(FOOTER_LINK, index === 0 && 'lg:-ms-3')} />
            </span>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-1">
          <Button
            size="icon"
            variant="subtle"
            onClick={toggleTheme}
            aria-label={messages.toolbar.toggleTheme}
            className="text-text-muted"
          >
            <Icon icon={SunMoon} />
          </Button>
          <RandomPoemButton locale={locale} />
        </div>
      </footer>
    </IslandErrorBoundary>
  );
}
