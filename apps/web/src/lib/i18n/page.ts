import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { localePath } from './locales';
import { MESSAGES } from './messages';

import type { Messages } from './messages/types';

export function pageLocale(locals: App.Locals): Locale {
  return locals.locale ?? DEFAULT_LOCALE;
}

export function localized(locale: Locale, path: string): string {
  return locale === DEFAULT_LOCALE ? path : localePath(locale, path);
}

export function messagesFor(locale: Locale): Messages {
  return MESSAGES[locale];
}

export function islandLocale(locale: Locale): { readonly locale?: Locale } {
  return locale === DEFAULT_LOCALE ? {} : { locale };
}

export function localeQuery(locale: Locale): { readonly locale?: Locale } {
  return locale === DEFAULT_LOCALE ? {} : { locale };
}
