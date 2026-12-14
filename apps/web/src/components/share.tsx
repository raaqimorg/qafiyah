'use client';

import { Image as ImageIcon, Share2, X } from 'lucide-react';
import { type Ref, useEffect, useId, useRef, useState } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { Icon, ICON_STROKE_WIDTH, iconVariants } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { captureEvent } from '@/lib/analytics/capture-event';
import { SITE_URL } from '@/lib/constants/config';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { reportError } from '@/lib/observability/report-error';
import { shareIntent, type ShareNetwork } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { drawVerseCard, type VerseCardText } from '@/lib/verse-image';
import { LOCALES, type Locale } from '@qafiyah/config';

type ShareLink = {
  readonly network: ShareNetwork;
  readonly iconPath: string;
};

const SHARE_LINKS: readonly ShareLink[] = [
  {
    network: 'telegram',
    iconPath: 'M15 10l-4 4l6 6l4 -16l-18 7l4 2l2 6l3 -4',
  },
  {
    network: 'whatsapp',
    iconPath:
      'M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9 M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1',
  },
  {
    network: 'facebook',
    iconPath: 'M7 10v4h3v7h4v-7h3l1 -4h-4v-2a1 1 0 0 1 1 -1h3v-4h-3a5 5 0 0 0 -5 5v2h-3',
  },
  {
    network: 'x',
    iconPath:
      'M4 4l11.733 16h4.267l-11.733 -16l-4.267 0 M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772',
  },
];

const SHARE_ICON = iconVariants();
const SHARE_ICON_STROKE = ICON_STROKE_WIDTH;

function ShareIcon({ iconPath }: { readonly iconPath: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={SHARE_ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={SHARE_ICON}
    >
      <path d={iconPath} />
    </svg>
  );
}

type VerseCard =
  | { readonly status: 'drawing' }
  | { readonly status: 'ready'; readonly file: File }
  | { readonly status: 'too-long' }
  | { readonly status: 'failed' };

const DOWNLOAD_URL_LIFETIME_MS = 40_000;

function useVerseCard(
  image: VerseCardText | undefined,
  fileName: string,
  direction: CanvasDirection
): VerseCard {
  const [drawn, setDrawn] = useState<{ readonly key: string; readonly card: VerseCard } | null>(
    null
  );
  const text = image?.text;
  const poet = image?.poet;
  const font = image?.font;
  const key = `${font}\n${poet}\n${text}`;
  useEffect(() => {
    if (text === undefined || poet === undefined || font === undefined) return;
    let isCurrent = true;
    void drawVerseCard({ text, poet, font }, fileName, direction).match(
      (file) => {
        if (!isCurrent) return;
        setDrawn({ key, card: file === null ? { status: 'too-long' } : { status: 'ready', file } });
      },
      (error) => {
        reportError('drawVerseCard failed', error, {
          feature: 'share-image',
          tags: { surface: 'client' },
        });
        if (isCurrent) setDrawn({ key, card: { status: 'failed' } });
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [key, text, poet, font, fileName, direction]);
  return drawn?.key === key ? drawn.card : { status: 'drawing' };
}

function downloadFile(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), DOWNLOAD_URL_LIFETIME_MS);
}

async function shareFile(file: File) {
  if (!('canShare' in navigator) || !navigator.canShare({ files: [file] })) {
    downloadFile(file);
    return;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    downloadFile(file);
  }
}

type ShareSheetProps = {
  readonly ref: Ref<HTMLDialogElement>;
  readonly title: string;
  readonly body: string;
  readonly path: string;
  readonly image?: VerseCardText;
};

export function ShareSheet({ ref, title, body, path, image }: ShareSheetProps) {
  const messages = useMessages();
  const titleId = useId();
  const url = `${SITE_URL}${path}`;
  const card = useVerseCard(image, messages.share.imageFile, LOCALES[messages.locale].dir);

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a click on the backdrop closes the dialog, because Safari lacks closedby, and Escape already closes it from the keyboard
    <dialog
      ref={ref}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      aria-labelledby={titleId}
      className="mx-0 mt-auto mb-0 w-full max-w-none rounded-t-3xl bg-surface-raised p-0 text-text shadow-xl backdrop:bg-black/50 motion-safe:transition-[translate,opacity] motion-safe:duration-200 motion-safe:ease-out sm:m-auto sm:w-80 sm:rounded-lg sm:border sm:border-border motion-safe:starting:open:translate-y-full sm:motion-safe:starting:open:translate-y-4 sm:motion-safe:starting:open:opacity-0"
    >
      <div className="pt-2 pb-[env(safe-area-inset-bottom)] sm:pt-0">
        <div
          aria-hidden="true"
          className="mx-auto h-1.5 w-9 rounded-full bg-text-subtle/30 sm:hidden"
        />
        <div className="flex items-center justify-between px-5 py-1 sm:py-2">
          <h2 id={titleId} className="text-text">
            {title}
          </h2>
          <form method="dialog">
            <IconButton type="submit" aria-label={messages.share.close} className="-me-3">
              <X className={SHARE_ICON} strokeWidth={SHARE_ICON_STROKE} />
            </IconButton>
          </form>
        </div>
        <ul className="flex flex-col px-3 py-2">
          {image !== undefined && card.status !== 'too-long' && (
            <li>
              <button
                type="button"
                onClick={() => {
                  if (card.status !== 'ready') return;
                  captureEvent('shared', { network: 'image' });
                  void shareFile(card.file);
                }}
                disabled={card.status !== 'ready'}
                aria-label={messages.share.image}
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'lg' }),
                  'w-full justify-start gap-3 px-2 text-text-muted hover:text-text'
                )}
              >
                <ImageIcon
                  className={SHARE_ICON}
                  strokeWidth={SHARE_ICON_STROKE}
                  aria-hidden="true"
                  focusable="false"
                />
                <span>
                  {card.status === 'failed'
                    ? messages.share.imageFailed
                    : messages.shareNetworks.image}
                </span>
              </button>
            </li>
          )}
          {SHARE_LINKS.map((link) => (
            <li key={link.network}>
              <a
                href={shareIntent(link.network, { body, url })}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={messages.share[link.network]}
                className="flex min-h-12 items-center gap-3 rounded-md px-2 text-text-muted focus-ring transition-colors hover:bg-surface-sunken hover:text-text"
                onClick={() => captureEvent('shared', { network: link.network })}
              >
                <ShareIcon iconPath={link.iconPath} />
                <span>{messages.shareNetworks[link.network]}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}

type ShareTriggerProps = {
  readonly onOpen: () => void;
  readonly className?: string;
};

export function ShareTrigger({ onOpen, className }: ShareTriggerProps) {
  const messages = useMessages();
  return (
    <IconButton
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={messages.share.open}
      className={className}
    >
      <Icon icon={Share2} />
    </IconButton>
  );
}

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  return (
    <>
      <ShareTrigger onOpen={() => dialogRef.current?.showModal()} className={className} />
      <ShareSheet ref={dialogRef} title={title} body={body} path={path} />
    </>
  );
}
