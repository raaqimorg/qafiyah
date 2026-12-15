import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import { NEW_TAB_LINK, NewTabIcon } from '@/components/ui/new-tab';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { getSettings } from '@/lib/settings/settings-store';
import { setTheme } from '@/lib/settings/theme-actions';
import { githubUrl, telegramUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { Theme } from '@/lib/settings/settings-schema';
import type { Locale } from '@qafiyah/config';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

type FooterLink = { readonly href: string; readonly name: string; readonly external: boolean };

export function footerLinks(locale: Locale): readonly FooterLink[] {
  const footer = messagesFor(locale).chrome.footer;
  return [
    { href: xProfileUrl(), name: footer.x, external: true },
    { href: telegramUrl(), name: footer.telegram, external: true },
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
      <PopoverTrigger className={cn(FOOTER_LINK, 'group gap-1')}>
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

const THEMES = [
  { value: 'system', icon: Monitor },
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
] as const satisfies readonly { readonly value: Theme; readonly icon: typeof Sun }[];

function ThemeMenu({ locale }: { readonly locale: Locale }) {
  const footer = messagesFor(locale).chrome.footer;
  const [theme, setThemeState] = useState<Theme>('system');
  const names: Record<Theme, string> = {
    system: footer.themeSystem,
    light: footer.themeLight,
    dark: footer.themeDark,
  };
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) setThemeState(getSettings().theme);
      }}
    >
      <DropdownMenuTrigger className={cn(FOOTER_LINK, 'group -ms-2 gap-1.5')}>
        <Icon icon={Moon} size="sm" className="dark:hidden" />
        <Icon icon={Sun} size="sm" className="hidden dark:block" />
        {footer.theme}
        <Icon
          icon={ChevronDown}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-44">
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            const picked = THEMES.find((item) => item.value === value);
            if (picked === undefined) return;
            setThemeState(picked.value);
            setTheme(picked.value);
          }}
        >
          {THEMES.map((item) => (
            <DropdownMenuRadioItem key={item.value} value={item.value}>
              <Icon icon={item.icon} size="sm" />
              {names[item.value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 xl:text-body',
          className
        )}
      >
        <div className="flex items-center gap-2">
          <ThemeMenu locale={locale} />
          <nav aria-label={footer.label}>
            <LinksMenu label={footer.links} links={links} />
          </nav>
        </div>
        <RandomPoemButton locale={locale} />
      </footer>
    </IslandErrorBoundary>
  );
}
