import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { ar } from './ar';
import { en } from './en';

import type { Messages } from './types';

export const MESSAGES = { [DEFAULT_LOCALE]: ar, en } as const satisfies Readonly<
  Record<Locale, Messages>
>;

export function messagesFor(locale: Locale): Messages {
  return MESSAGES[locale];
}
