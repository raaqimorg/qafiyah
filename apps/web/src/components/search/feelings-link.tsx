import { Sparkles } from 'lucide-react';

import { Icon } from '@/components/ui/icon';
import { useMessages } from '@/lib/i18n/messages-context';
import { localized } from '@/lib/i18n/page';
import { feelingUrl } from '@/lib/urls';

import type { Locale } from '@qafiyah/config';

export function FeelingsLink({
  placeholder = false,
  locale,
}: {
  readonly placeholder?: boolean;
  readonly locale?: Locale;
}) {
  const messages = useMessages(locale);
  return (
    <a
      href={localized(messages.locale, feelingUrl())}
      tabIndex={placeholder ? -1 : undefined}
      aria-hidden={placeholder ? 'true' : undefined}
      className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-transparent px-4 text-base whitespace-nowrap text-text-subtle focus-ring transition-colors hover:bg-surface-hover hover:text-text-muted"
    >
      <Icon icon={Sparkles} size="sm" className="text-highlight" />
      <span>{messages.search.feelingsLabel}</span>
    </a>
  );
}
