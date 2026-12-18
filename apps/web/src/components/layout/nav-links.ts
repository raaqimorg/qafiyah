import type { NavSection } from '@/lib/i18n/messages/types';

type NavLink = {
  readonly section: NavSection;
  readonly href: string;
};

export const NAV_LINKS = [
  { section: 'home', href: '/' },
  { section: 'poets', href: '/poets' },
  { section: 'eras', href: '/eras' },
  { section: 'feelings', href: '/feelings' },
  { section: 'themes', href: '/themes' },
  { section: 'meters', href: '/meters' },
  { section: 'rhymes', href: '/rhymes' },
  { section: 'words', href: '/words' },
  { section: 'collections', href: '/collections' },
] as const satisfies readonly NavLink[];
