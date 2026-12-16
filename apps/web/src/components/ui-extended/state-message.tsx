import { Frown, Loader2, SearchIcon, type LucideIcon } from 'lucide-react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { textLinkVariants } from '@/components/ui/text-link';
import { SUPPORT_EMAIL } from '@/lib/constants/config';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

import type { Locale } from '@qafiyah/config';
import type { ReactNode } from 'react';

type StateAction =
  | { readonly label: string; readonly onAction: () => void }
  | { readonly label: string; readonly href: string };

type StateMessageProps = {
  readonly variant: 'loading' | 'empty' | 'error';
  readonly text: ReactNode;
  readonly detail?: string | undefined;
  readonly action?: StateAction | undefined;
  readonly icon?: LucideIcon | undefined;
  readonly locale?: Locale | undefined;
  readonly className?: string | undefined;
};

const FRAME_CLASS = {
  empty: 'border-border bg-surface-sunken text-text-subtle',
  error: 'border-danger bg-surface-raised text-danger',
} as const;

const BUTTON_VARIANT = { empty: 'outline', error: 'destructive-outline' } as const;

function ActionControl({
  action,
  variant,
}: {
  readonly action: StateAction;
  readonly variant: 'empty' | 'error';
}) {
  const look = { variant: BUTTON_VARIANT[variant], size: 'sm' } as const;
  return 'href' in action ? (
    <a href={action.href} className={buttonVariants(look)}>
      {action.label}
    </a>
  ) : (
    <Button onClick={action.onAction} {...look}>
      {action.label}
    </Button>
  );
}

export function StateMessage({
  variant,
  text,
  detail,
  action,
  icon,
  locale,
  className,
}: StateMessageProps) {
  const messages = useMessages(locale);
  if (variant === 'loading') {
    return (
      <div className={cn('flex flex-col items-center gap-3 p-6 text-text-subtle', className)}>
        <Icon icon={Loader2} size="lg" className="motion-safe:animate-spin" />
        <span className="sr-only">{text}</span>
        {detail !== undefined && <p className="text-micro">{detail}</p>}
      </div>
    );
  }
  return (
    <div
      role={variant === 'error' ? 'alert' : undefined}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-3 rounded-lg border px-4 py-8 text-center',
        FRAME_CLASS[variant],
        className
      )}
    >
      <Icon icon={icon ?? (variant === 'error' ? Frown : SearchIcon)} size="xl" />
      <p className="text-caption wrap-anywhere">{text}</p>
      {detail !== undefined && <p className="text-micro wrap-anywhere">{detail}</p>}
      {variant === 'error' && (
        <p className="text-micro wrap-anywhere">
          {messages.errors.supportPrefix}{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            dir="ltr"
            className={textLinkVariants({ tone: 'danger' })}
          >
            {SUPPORT_EMAIL}
          </a>
        </p>
      )}
      {action !== undefined && <ActionControl action={action} variant={variant} />}
    </div>
  );
}
