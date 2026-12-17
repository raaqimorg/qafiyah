'use client';

import { Image as ImageIcon, Share2, X } from 'lucide-react';
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { BRAND_MARKS } from '@/components/ui/brand-marks';
import { Button, buttonVariants } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { NEW_TAB_LINK, NewTabIcon } from '@/components/ui/new-tab';
import { SITE_URL } from '@/env';
import { trackEvent, type EventParams } from '@/lib/analytics/track-event';
import { cn } from '@/lib/class-names';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { reportError } from '@/lib/observability/report-error';
import { drawVerseImage, type VerseImageText } from '@/lib/poems/verse-image';
import { shareIntent, type ShareNetwork } from '@/lib/urls';
import { HEADING } from '@/styles/design-tokens';
import { LOCALES, type Locale } from '@qafiyah/config';

const SHARE_NETWORKS = [
  'telegram',
  'whatsapp',
  'facebook',
  'x',
] as const satisfies readonly ShareNetwork[];

const SHARE_ROW_LAYOUT = 'w-full justify-start gap-3 px-2 text-text-muted hover:text-text';
const SHARE_ROW = cn(buttonVariants({ variant: 'subtle', size: 'lg' }), SHARE_ROW_LAYOUT);

export type VerseImageState =
  | { readonly kind: 'drawing' }
  | { readonly kind: 'ready'; readonly file: File }
  | { readonly kind: 'too-long' }
  | { readonly kind: 'failed' };

const DOWNLOAD_URL_LIFETIME_MILLISECONDS = 40_000;

function useVerseImage(
  image: VerseImageText | undefined,
  fileName: string,
  direction: CanvasDirection
): VerseImageState {
  const [drawn, setDrawn] = useState<{
    readonly key: string;
    readonly verseImage: VerseImageState;
  } | null>(null);
  const text = image?.text;
  const poet = image?.poet;
  const font = image?.font;
  const key = `${font}\n${poet}\n${text}`;
  useEffect(() => {
    if (text === undefined || poet === undefined || font === undefined) return;
    let isCurrent = true;
    void drawVerseImage({ text, poet, font }, fileName, direction).match(
      (file) => {
        if (!isCurrent) return;
        setDrawn({
          key,
          verseImage: file === null ? { kind: 'too-long' } : { kind: 'ready', file },
        });
      },
      (error) => {
        reportError('drawVerseCard failed', error, {
          feature: 'verse-image',
          tags: { surface: 'client' },
        });
        if (isCurrent) setDrawn({ key, verseImage: { kind: 'failed' } });
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [key, text, poet, font, fileName, direction]);
  return drawn?.key === key ? drawn.verseImage : { kind: 'drawing' };
}

function downloadFile(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), DOWNLOAD_URL_LIFETIME_MILLISECONDS);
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

type ShareImageRowProps = {
  readonly verseImage: VerseImageState;
  readonly shared?: EventParams;
};

export function ShareImageRow({ verseImage, shared }: ShareImageRowProps) {
  const messages = useMessages();
  const isFailed = verseImage.kind === 'failed';
  const failure = isFailed ? messages.share.imageFailed : '';
  return (
    <>
      <Button
        type="button"
        variant="subtle"
        size="lg"
        onClick={() => {
          if (verseImage.kind !== 'ready') return;
          trackEvent('share', { ...shared, method: 'image' });
          void shareFile(verseImage.file);
        }}
        aria-disabled={verseImage.kind !== 'ready'}
        aria-busy={verseImage.kind === 'drawing'}
        aria-label={isFailed ? undefined : messages.share.image}
        className={SHARE_ROW_LAYOUT}
      >
        <Icon icon={ImageIcon} />
        <span>{isFailed ? messages.share.imageFailed : messages.shareNetworks.image}</span>
      </Button>
      <p role="status" className="sr-only">
        {failure}
      </p>
    </>
  );
}

type ShareSheetProps = {
  readonly ref: Ref<HTMLDialogElement>;
  readonly title: string;
  readonly text: string;
  readonly path: string;
  readonly image?: VerseImageText;
};

export function openShareSheet(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
  dialog?.focus();
}

function sharedContentType(path: string): string {
  return path.includes('/poets/') ? 'poet' : 'poem';
}

export function ShareSheet({ ref, title, text, path, image }: ShareSheetProps) {
  const messages = useMessages();
  const titleId = useId();
  const url = `${SITE_URL}${path}`;
  const verseImage = useVerseImage(image, messages.share.imageFile, LOCALES[messages.locale].dir);
  const shared = {
    content_type: image === undefined ? sharedContentType(path) : 'quote',
    item_id: path,
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a click on the backdrop closes the dialog, because Safari lacks closedby, and Escape already closes it from the keyboard
    <dialog
      ref={ref}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cn(
        cardVariants({ variant: 'dialog' }),
        'mx-0 mt-auto mb-0 w-full max-w-none rounded-t-sheet p-0 outline-hidden motion-safe:transition-[translate,opacity] motion-safe:duration-fast motion-safe:ease-out sm:m-auto sm:w-80 sm:rounded-lg sm:border sm:border-border motion-safe:starting:open:translate-y-full sm:motion-safe:starting:open:translate-y-4 sm:motion-safe:starting:open:opacity-0'
      )}
    >
      <div className="pt-2 pb-safe sm:pt-0">
        <div className="flex items-center justify-between px-5 py-1 sm:py-2">
          <h2 id={titleId} className={HEADING.section}>
            {title}
          </h2>
          <form method="dialog">
            <Button
              size="icon"
              variant="subtle"
              type="submit"
              aria-label={messages.share.close}
              className="-me-3"
            >
              <Icon icon={X} />
            </Button>
          </form>
        </div>
        <ul className="flex flex-col px-3 py-2">
          {image !== undefined && verseImage.kind !== 'too-long' && (
            <li>
              <ShareImageRow verseImage={verseImage} shared={shared} />
            </li>
          )}
          {SHARE_NETWORKS.map((network) => (
            <li key={network}>
              <a
                href={shareIntent(network, { text, url })}
                {...NEW_TAB_LINK}
                aria-label={messages.share[network]}
                className={SHARE_ROW}
                onClick={() => trackEvent('share', { ...shared, method: network })}
              >
                <Icon icon={BRAND_MARKS[network]} />
                <span>{messages.shareNetworks[network]}</span>
                <NewTabIcon />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}

type ShareTriggerProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-pressed' | 'onClick'
> & {
  readonly onOpen: () => void;
};

export const ShareTrigger = forwardRef<HTMLButtonElement, ShareTriggerProps>(
  ({ onOpen, ...props }, ref) => {
    const messages = useMessages();
    return (
      <Button
        {...props}
        ref={ref}
        size="icon"
        variant="subtle"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={messages.share.open}
      >
        <Icon icon={Share2} />
      </Button>
    );
  }
);
ShareTrigger.displayName = 'ShareTrigger';

type SelectedVersesShareButtonProps = {
  readonly top: number;
  readonly onShare: () => void;
};

export function SelectedVersesShareButton({ top, onShare }: SelectedVersesShareButtonProps) {
  const messages = useMessages();
  return (
    <Button
      size="sm"
      aria-haspopup="dialog"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onShare}
      style={{ top }}
      className="absolute inset-x-0 z-10 mx-auto mt-2 w-fit shadow-overlay select-none motion-safe:transition-opacity motion-safe:duration-fast motion-safe:starting:opacity-0"
    >
      <Icon icon={Share2} />
      {messages.share.selectedVerses}
    </Button>
  );
}

type ShareButtonProps = {
  readonly title: string;
  readonly text: string;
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

function ShareButtonBody({ title, text, path, className }: ShareButtonProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  return (
    <>
      <ShareTrigger onOpen={() => openShareSheet(dialogRef.current)} className={className} />
      <ShareSheet ref={dialogRef} title={title} text={text} path={path} />
    </>
  );
}
