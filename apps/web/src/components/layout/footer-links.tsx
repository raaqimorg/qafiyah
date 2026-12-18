import { CodeXml, FileText, HeartHandshake, Info, Languages, ShieldCheck } from 'lucide-react';

import { BRAND_MARKS } from '@/components/ui/brand-marks';
import { Icon, type IconGlyphProps } from '@/components/ui/icon';
import { NEW_TAB_LINK } from '@/components/ui/new-tab';
import { textLinkVariants } from '@/components/ui/text-link';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { GITHUB_URL, TELEGRAM_URL, X_PROFILE_URL, type Locale } from '@qafiyah/config';

import type { OtherLocale } from '@/lib/i18n/alternates';
import type { ComponentType } from 'react';

export const FOOTER_LINK = cn(textLinkVariants({ variant: 'nav' }), 'px-2 sm:px-3');
export const MENU_ROW = cn(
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
      data-link-group={link.group}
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
