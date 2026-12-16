import {
  ChevronDown,
  CodeXml,
  FileText,
  HeartHandshake,
  Info,
  Languages,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';

import { BRAND_MARKS } from '@/components/ui/brand-marks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Icon, type IconGlyphProps } from '@/components/ui/icon';
import { NEW_TAB_LINK, NewTabIcon } from '@/components/ui/new-tab';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textLinkVariants } from '@/components/ui/text-link';
import { localized, messagesFor } from '@/lib/i18n/page';
import { getSettings } from '@/lib/settings/settings-store';
import { setTheme } from '@/lib/settings/theme-actions';
import { githubUrl, telegramUrl, xProfileUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { LOCALES, type Locale } from '@qafiyah/config';

import { IslandErrorBoundary } from './island-error-boundary';
import { RandomPoemButton } from './random-poem-button';

import type { OtherLanguage } from '@/lib/i18n/alternates';
import type { Theme } from '@/lib/settings/settings-schema';
import type { ComponentType } from 'react';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');

type FooterLinkGroup = 'language' | 'social' | 'site' | 'legal';

type FooterLink = {
  readonly href: string;
  readonly name: string;
  readonly icon: ComponentType<IconGlyphProps>;
  readonly group: FooterLinkGroup;
  readonly external: boolean;
  readonly language?: Locale;
};

export function footerLinks(
  locale: Locale,
  languages: readonly OtherLanguage[] = []
): readonly FooterLink[] {
  const { footer, languages: languageNames } = messagesFor(locale).chrome;
  return [
    ...languages.map((language) => ({
      href: language.href,
      name: languageNames[language.locale],
      icon: Languages,
      group: 'language' as const,
      external: false,
      language: language.locale,
    })),
    { href: xProfileUrl(), name: footer.x, icon: BRAND_MARKS.x, group: 'social', external: true },
    {
      href: telegramUrl(),
      name: footer.telegram,
      icon: BRAND_MARKS.telegram,
      group: 'social',
      external: true,
    },
    {
      href: githubUrl(),
      name: footer.github,
      icon: BRAND_MARKS.github,
      group: 'social',
      external: true,
    },
    {
      href: localized(locale, '/about'),
      name: footer.about,
      icon: Info,
      group: 'site',
      external: false,
    },
    {
      href: localized(locale, '/sponsorship'),
      name: footer.sponsorship,
      icon: HeartHandshake,
      group: 'site',
      external: false,
    },
    {
      href: localized(locale, '/developers'),
      name: footer.developers,
      icon: CodeXml,
      group: 'site',
      external: false,
    },
    {
      href: localized(locale, '/privacy'),
      name: footer.privacy,
      icon: ShieldCheck,
      group: 'legal',
      external: false,
    },
    {
      href: localized(locale, '/terms'),
      name: footer.terms,
      icon: FileText,
      group: 'legal',
      external: false,
    },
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
      hrefLang={link.language}
      {...(link.external ? NEW_TAB_LINK : {})}
      className={className}
    >
      <Icon icon={link.icon} size="sm" />
      <span>{link.name}</span>
      {link.external && <NewTabIcon />}
    </a>
  );
}

function groupLinks(links: readonly FooterLink[]): readonly (readonly FooterLink[])[] {
  const groups: FooterLink[][] = [];
  for (const link of links) {
    const last = groups.at(-1);
    if (last?.[0]?.group === link.group) last.push(link);
    else groups.push([link]);
  }
  return groups;
}

export function FooterLinkList({ links }: { readonly links: readonly FooterLink[] }) {
  return (
    <div>
      {groupLinks(links).map((group, index) => (
        <ul
          key={group[0]?.group}
          className={cn('flex flex-col', index > 0 && 'mt-1 border-t border-border pt-1')}
        >
          {group.map((link) => (
            <li key={link.href}>
              <LinkAnchor
                link={link}
                className={cn(
                  FOOTER_LINK,
                  'flex w-full justify-start gap-2.5 rounded-sm px-3 hover:bg-surface-hover active:bg-surface-pressed'
                )}
              />
            </li>
          ))}
        </ul>
      ))}
    </div>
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
      <PopoverTrigger className={cn(FOOTER_LINK, 'group -me-2 gap-1 sm:-me-3')}>
        <span>{label}</span>
        <Icon
          icon={ChevronDown}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </PopoverTrigger>
      <PopoverContent
        inline
        arrow
        side="top"
        align="end"
        aria-label={label}
        className="w-44 max-w-(--radix-popover-content-available-width) p-1 data-[state=closed]:hidden"
      >
        <FooterLinkList links={links} />
      </PopoverContent>
    </Popover>
  );
}

const NO_LANGUAGES: readonly OtherLanguage[] = [];

const THEMES = ['system', 'light', 'dark'] as const satisfies readonly Theme[];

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
      modal={false}
      dir={LOCALES[locale].dir}
      onOpenChange={(open) => {
        if (open) setThemeState(getSettings().theme);
      }}
    >
      <DropdownMenuTrigger className={cn(FOOTER_LINK, 'group gap-1.5')}>
        <span>{footer.theme}</span>
        <Icon
          icon={ChevronDown}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent arrow side="top" align="end" className="w-44">
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            const picked = THEMES.find((item) => item === value);
            if (picked === undefined) return;
            setThemeState(picked);
            setTheme(picked);
          }}
        >
          {THEMES.map((item) => (
            <DropdownMenuRadioItem key={item} value={item}>
              {names[item]}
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
  languages = NO_LANGUAGES,
}: {
  className?: string;
  locale?: Locale | undefined;
  languages?: readonly OtherLanguage[];
}) {
  const footer = messagesFor(locale).chrome.footer;
  const links = footerLinks(locale, languages);
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 xl:text-body',
          className
        )}
      >
        <RandomPoemButton locale={locale} />
        <div className="ms-auto flex items-center gap-2">
          <ThemeMenu locale={locale} />
          <nav aria-label={footer.label}>
            <LinksMenu label={footer.links} links={links} />
          </nav>
        </div>
      </footer>
    </IslandErrorBoundary>
  );
}
