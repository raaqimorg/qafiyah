import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

export type TranslatedLocale = Exclude<Locale, typeof DEFAULT_LOCALE>;

function isTranslatedLocale(value: string): value is TranslatedLocale {
  return value !== DEFAULT_LOCALE && Object.hasOwn(LOCALES, value);
}

export const TRANSLATED_LOCALES: readonly TranslatedLocale[] = Object.keys(LOCALES).filter((key) =>
  isTranslatedLocale(key)
);

export function findTranslatedLocale(param: string | undefined): TranslatedLocale | null {
  return param !== undefined && isTranslatedLocale(param) ? param : null;
}

export function knownTranslatedLocales(locales: readonly string[]): readonly TranslatedLocale[] {
  return TRANSLATED_LOCALES.filter((locale) => locales.includes(locale));
}

export function searchTextDirection(locale: Locale): 'rtl' | 'auto' {
  return locale === DEFAULT_LOCALE ? 'rtl' : 'auto';
}

export function localePath(locale: TranslatedLocale, path: string): string {
  const root = path === '/' || path.startsWith('/?') || path.startsWith('/#');
  return root ? `/${locale}${path.slice(1)}` : `/${locale}${path}`;
}

export type LocaleRoute = { readonly locale: TranslatedLocale; readonly path: string };

const UNTRANSLATED_PATH_PREFIXES = ['/api/', '/auth/', '/sitemap', '/.well-known/', '/_'] as const;
const UNTRANSLATED_PATHS = [
  '/healthz',
  '/robots.txt',
  '/llms.txt',
  '/sitemap-index.xml',
  '/account/api-keys',
  '/404',
  '/500',
] as const;

export function isTranslatablePath(path: string): boolean {
  return (
    !UNTRANSLATED_PATH_PREFIXES.some((prefix) => path.startsWith(prefix)) &&
    !UNTRANSLATED_PATHS.some((page) => path === page)
  );
}

export function localeRoute(pathname: string): LocaleRoute | null {
  const [, first, ...rest] = pathname.split('/');
  const locale = findTranslatedLocale(first);
  if (locale === null) return null;
  const path = `/${rest.join('/')}`;
  if (path.startsWith('//')) return null;
  return isTranslatablePath(path) ? { locale, path } : null;
}

export function pageLocale(locals: App.Locals): Locale {
  return locals.locale ?? DEFAULT_LOCALE;
}

export function pathForLocale(locale: Locale, path: string): string {
  return locale === DEFAULT_LOCALE ? path : localePath(locale, path);
}

export function localeParam(locale: Locale): { readonly locale?: Locale } {
  return locale === DEFAULT_LOCALE ? {} : { locale };
}
