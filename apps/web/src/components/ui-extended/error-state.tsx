'use client';

import { Frown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SUPPORT_EMAIL } from '@/lib/constants/config';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';
import { LOCALES } from '@qafiyah/config';

function SupportLine({ className }: { readonly className?: string }) {
  const { errors } = useMessages();
  return (
    <p className={cn('text-center text-xs text-danger md:text-sm', className)}>
      {errors.supportPrefix}{' '}
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        dir="ltr"
        className="rounded-sm text-danger underline underline-offset-2 focus-ring"
      >
        {SUPPORT_EMAIL}
      </a>
    </p>
  );
}

type ErrorStateProps = {
  readonly message?: string;
  readonly onRetry?: () => void;
  readonly className?: string;
};

export function ErrorState({ message, onRetry, className }: ErrorStateProps) {
  const messages = useMessages();
  return (
    <Card
      dir={LOCALES[messages.locale].dir}
      className={cn(
        'flex flex-col items-center justify-center gap-3 border-danger px-4 py-8',
        className
      )}
    >
      <Frown className="h-12 w-12 text-danger md:h-16 md:w-16" aria-hidden="true" />
      <p className="text-center text-sm text-danger md:text-base">
        {message ?? messages.errors.unexpected}
      </p>
      <SupportLine />
      {onRetry && (
        <Button
          type="button"
          onClick={onRetry}
          variant="outline"
          size="sm"
          className="mt-2 border-danger text-xs text-danger md:text-sm"
        >
          {messages.errors.retry}
        </Button>
      )}
    </Card>
  );
}
