import { createContext, useContext, type ReactNode } from 'react';

import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { MESSAGES } from './messages';

import type { Messages } from './messages/types';

const MessagesContext = createContext<Messages>(MESSAGES[DEFAULT_LOCALE]);

export function MessagesProvider({
  locale = DEFAULT_LOCALE,
  children,
}: {
  readonly locale?: Locale | undefined;
  readonly children: ReactNode;
}) {
  return <MessagesContext value={MESSAGES[locale]}>{children}</MessagesContext>;
}

export function useMessages(locale?: Locale): Messages {
  const messages = useContext(MessagesContext);
  return locale === undefined ? messages : MESSAGES[locale];
}
