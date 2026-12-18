import {
  ChevronUp,
  CodeXml,
  Cookie,
  FileText,
  HeartHandshake,
  Info,
  Languages,
  ShieldCheck,
} from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useState } from 'react';

import { IslandErrorBoundary } from '@/components/island-error-boundary';
import { RandomPoemButton } from '@/components/poem/random-poem-button';
import { BRAND_MARKS } from '@/components/ui/brand-marks';
import { Icon, type IconGlyphProps } from '@/components/ui/icon';
import { NEW_TAB_LINK } from '@/components/ui/new-tab';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { textLinkVariants } from '@/components/ui/text-link';
import { openConsentBanner, readConsentRequired } from '@/lib/analytics/consent-choice';
import { trackEvent } from '@/lib/analytics/track-event';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { setColorScheme } from '@/lib/settings/color-scheme-actions';
import { getSettings } from '@/lib/settings/settings-store';
import { GITHUB_URL, LOCALES, TELEGRAM_URL, X_PROFILE_URL, type Locale } from '@qafiyah/config';

import type { OtherLocale } from '@/lib/i18n/alternates';
import type { ColorScheme } from '@/lib/settings/settings-schema';
import type { ComponentType } from 'react';

const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');
const MENU_ROW = cn(
  FOOTER_LINK,
  'flex w-full justify-start gap-2.5 rounded-sm px-3 hover:bg-surface-hover active:bg-surface-pressed'
);

type FooterLinkGroup = 'social' | 'site' | 'legal';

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
  locales: readonly OtherLocale[] = []
): readonly FooterLink[] {
  const footer = messagesFor(locale).layout.footer;
  return [
    { href: X_PROFILE_URL, name: footer.x, icon: BRAND_MARKS.x, group: 'social', external: true },
    {
      href: TELEGRAM_URL,
      name: footer.telegram,
      icon: BRAND_MARKS.telegram,
      group: 'social',
      external: true,
    },
    {
      href: GITHUB_URL,
      name: footer.github,
      icon: BRAND_MARKS.github,
      group: 'social',
      external: true,
    },
    {
      href: pathForLocale(locale, '/about'),
      name: footer.about,
      icon: Info,
      group: 'site',
      external: false,
    },
    ...locales.map((other) => ({
      href: other.href,
      name: footer.switchLanguage,
      icon: Languages,
      group: 'site' as const,
      external: false,
      language: other.locale,
    })),
    {
      href: pathForLocale(locale, '/sponsorship'),
      name: footer.sponsorship,
      icon: HeartHandshake,
      group: 'site',
      external: false,
    },
    {
      href: pathForLocale(locale, '/developers'),
      name: footer.developers,
      icon: CodeXml,
      group: 'site',
      external: false,
    },
    {
      href: pathForLocale(locale, '/privacy'),
      name: footer.privacy,
      icon: ShieldCheck,
      group: 'legal',
      external: false,
    },
    {
      href: pathForLocale(locale, '/terms'),
      name: footer.terms,
      icon: FileText,
      group: 'legal',
      external: false,
    },
  ];
}

function trackMenuLink(link: FooterLink) {
  if (link.language === undefined) {
    trackEvent('menu_link_click', { link_group: link.group, link_url: link.href });
  } else {
    trackEvent('language_switch', { to_locale: link.language });
  }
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
      onClick={() => trackMenuLink(link)}
      className={className}
    >
      <Icon icon={link.icon} size="sm" />
      <span>{link.name}</span>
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
              <LinkAnchor link={link} className={MENU_ROW} />
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

const NO_OTHER_LOCALES: readonly OtherLocale[] = [];

const COLOR_SCHEMES = ['system', 'light', 'dark'] as const satisfies readonly ColorScheme[];

function ColorSchemePicker({
  locale,
  colorScheme,
  onChange,
}: {
  readonly locale: Locale;
  readonly colorScheme: ColorScheme;
  readonly onChange: (colorScheme: ColorScheme) => void;
}) {
  const footer = messagesFor(locale).layout.footer;
  const names: Record<ColorScheme, string> = {
    system: footer.colorSchemeSystem,
    light: footer.colorSchemeLight,
    dark: footer.colorSchemeDark,
  };
  return (
    <ToggleGroup.Root
      type="single"
      dir={LOCALES[locale].dir}
      value={colorScheme}
      onValueChange={(value) => {
        const picked = COLOR_SCHEMES.find((item) => item === value);
        if (picked !== undefined) onChange(picked);
      }}
      aria-label={footer.colorScheme}
      className="grid grid-cols-3 gap-0.5 rounded-md bg-surface-sunken p-0.5"
    >
      {COLOR_SCHEMES.map((item) => (
        <ToggleGroup.Item
          key={item}
          value={item}
          className="min-h-11 rounded-sm text-caption text-text-muted focus-ring select-none hover:text-text data-[state=on]:bg-surface-raised data-[state=on]:text-text data-[state=on]:shadow-raised forced-colors:data-[state=on]:bg-system-highlight forced-colors:data-[state=on]:text-system-highlight-text forced-colors:data-[state=on]:forced-color-adjust-none"
        >
          {names[item]}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

function FooterMenu({
  locale,
  links,
}: {
  readonly locale: Locale;
  readonly links: readonly FooterLink[];
}) {
  const footer = messagesFor(locale).layout.footer;
  const [colorScheme, setColorSchemeState] = useState<ColorScheme>('system');
  const [isOpen, setIsOpen] = useState(false);
  const [isConsentRequired, setIsConsentRequired] = useState(false);
  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        if (open) {
          setColorSchemeState(getSettings().colorScheme);
          setIsConsentRequired(readConsentRequired() === true);
        }
        setIsOpen(open);
      }}
    >
      <PopoverTrigger className={cn(FOOTER_LINK, 'group -me-2 gap-1 sm:-me-3')}>
        <span>{footer.more}</span>
        <Icon
          icon={ChevronUp}
          size="sm"
          className="group-aria-expanded:rotate-180 motion-safe:transition-transform"
        />
      </PopoverTrigger>
      <PopoverContent
        inline
        arrow
        side="top"
        align="end"
        aria-label={footer.more}
        className="w-52 max-w-(--radix-popover-content-available-width) p-1 data-[state=closed]:hidden"
      >
        <div className="p-1">
          <ColorSchemePicker
            locale={locale}
            colorScheme={colorScheme}
            onChange={(picked) => {
              setColorSchemeState(picked);
              setColorScheme(picked);
            }}
          />
        </div>
        <nav aria-label={footer.label} className="mt-1 border-t border-border pt-1">
          <FooterLinkList links={links} />
          {isConsentRequired && (
            <button
              type="button"
              className={MENU_ROW}
              onClick={() => {
                setIsOpen(false);
                trackEvent('menu_link_click', { link_group: 'legal', link_url: 'cookie-settings' });
                openConsentBanner();
              }}
            >
              <Icon icon={Cookie} size="sm" />
              <span>{footer.cookieSettings}</span>
            </button>
          )}
        </nav>
      </PopoverContent>
    </Popover>
  );
}

export function Footer({
  className,
  locale = 'ar',
  locales = NO_OTHER_LOCALES,
}: {
  className?: string;
  locale?: Locale | undefined;
  locales?: readonly OtherLocale[];
}) {
  return (
    <IslandErrorBoundary feature="footer" fallback={null}>
      <footer
        className={cn(
          'relative flex w-full flex-wrap items-center justify-between gap-x-4 py-4 text-caption text-text-muted in-data-[in-app-browser=x]:pb-14 xl:text-body',
          className
        )}
      >
        <RandomPoemButton locale={locale} />
        <div className="ms-auto flex items-center">
          <FooterMenu locale={locale} links={footerLinks(locale, locales)} />
        </div>
      </footer>
    </IslandErrorBoundary>
  );
}
