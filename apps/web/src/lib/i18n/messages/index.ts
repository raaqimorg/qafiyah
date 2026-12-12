import { en } from './en';

import type { Messages } from './types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export const MESSAGES = { en } as const satisfies Readonly<Record<TranslatedLocale, Messages>>;
