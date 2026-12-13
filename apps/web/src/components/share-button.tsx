'use client';

import { Share2 } from 'lucide-react';
import { useRef } from 'react';

import { SHARE_ICON, SHARE_ICON_STROKE, ShareSheet } from '@/components/share-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

import type { Locale } from '@qafiyah/config';

type ShareButtonProps = {
  readonly title: string;
  readonly body: string;
  readonly path: string;
  readonly className?: string;
};

export function ShareButton({
  locale,
  ...props
}: ShareButtonProps & { readonly locale?: Locale | undefined }) {
  return locale === undefined ? (
    <ShareButtonBody {...props} />
  ) : (
    <MessagesProvider locale={locale}>
      <ShareButtonBody {...props} />
    </MessagesProvider>
  );
}

function ShareButtonBody({ title, body, path, className }: ShareButtonProps) {
  const messages = useMessages();
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <IconButton
        onClick={() => dialogRef.current?.showModal()}
        aria-haspopup="dialog"
        aria-label={messages.share.open}
        className={cn('min-w-9 opacity-75 transition hover:opacity-100 sm:min-w-11', className)}
      >
        <Share2 className={SHARE_ICON} strokeWidth={SHARE_ICON_STROKE} />
      </IconButton>
      <ShareSheet ref={dialogRef} title={title} body={body} path={path} />
    </>
  );
}
