'use client';

import {
  Check,
  Copy,
  ListChevronsDownUp,
  ListChevronsUpDown,
  Minus,
  Plus,
  RemoveFormatting,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Toolbar, ToolbarButton, ToolbarGroup } from '@/components/ui/toolbar';
import { trackEvent } from '@/lib/analytics/track-event';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';
import { POEM_SCALE, stepScale } from '@/lib/poems/poem-scale';
import { LOCALES, type Locale } from '@qafiyah/config';

const COPY_STATUS_MILLISECONDS = { copied: 2000, failed: 5000 } as const;

type CopyStatus = 'idle' | keyof typeof COPY_STATUS_MILLISECONDS;

export function CopyPoemView({
  status,
  onCopy,
}: {
  readonly status: CopyStatus;
  readonly onCopy: () => void;
}) {
  const messages = useMessages();
  const statusText = {
    idle: '',
    copied: messages.toolbar.poemCopied,
    failed: messages.toolbar.copyFailed,
  }[status];
  return (
    <>
      <ToolbarButton asChild>
        <Button
          size="icon"
          variant="subtle"
          onClick={() => {
            trackEvent('copy_poem', { method: 'button' });
            onCopy();
          }}
          aria-label={messages.toolbar.copyPoem}
        >
          {status === 'copied' ? <Icon icon={Check} /> : <Icon icon={Copy} />}
        </Button>
      </ToolbarButton>
      <span
        role="status"
        className={
          status === 'failed'
            ? cn(
                cardVariants({ variant: 'popover' }),
                'absolute inset-x-0 top-full z-10 mx-auto w-fit max-w-full px-2 py-1 text-center text-micro text-text'
              )
            : 'sr-only'
        }
      >
        {statusText}
      </span>
    </>
  );
}

function CopyPoemButton({ text }: { readonly text: string }) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timeout = window.setTimeout(() => setStatus('idle'), COPY_STATUS_MILLISECONDS[status]);
    return () => window.clearTimeout(timeout);
  }, [status]);
  const handleCopy = async () => {
    setStatus('idle');
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };
  return (
    <CopyPoemView
      status={status}
      onCopy={() => {
        void handleCopy();
      }}
    />
  );
}

type PoemToolbarProps = {
  readonly fontScale: number;
  readonly spacingScale: number;
  readonly areDiacriticsShown: boolean;
  readonly copyText: string;
  readonly onFontScaleChange: (scale: number) => void;
  readonly onSpacingScaleChange: (scale: number) => void;
  readonly onToggleDiacritics: () => void;
  readonly children?: ReactNode;
};

export function formatScaleAnnouncement(label: string, scale: number, locale: Locale): string {
  const format = new Intl.NumberFormat(locale === 'ar' ? 'ar-SA' : locale, { style: 'percent' });
  return `${label} ${format.format(scale)}`;
}

export function PoemToolbar({
  fontScale,
  spacingScale,
  areDiacriticsShown,
  copyText,
  onFontScaleChange,
  onSpacingScaleChange,
  onToggleDiacritics,
  children,
}: PoemToolbarProps) {
  const messages = useMessages();
  const [announcement, setAnnouncement] = useState('');
  const stepFontScale = (direction: 1 | -1) => {
    const next = stepScale(fontScale, direction, POEM_SCALE.font);
    if (next === fontScale) return;
    onFontScaleChange(next);
    setAnnouncement(
      formatScaleAnnouncement(messages.toolbar.fontSizeStatus, next, messages.locale)
    );
    trackEvent('setting_change', { setting: 'poem_font_scale', value: next });
  };
  const stepSpacingScale = (direction: 1 | -1) => {
    const next = stepScale(spacingScale, direction, POEM_SCALE.spacing);
    if (next === spacingScale) return;
    onSpacingScaleChange(next);
    setAnnouncement(formatScaleAnnouncement(messages.toolbar.spacingStatus, next, messages.locale));
    trackEvent('setting_change', { setting: 'poem_spacing_scale', value: next });
  };
  return (
    <>
      <Toolbar aria-label={messages.toolbar.label} dir={LOCALES[messages.locale].dir}>
        <ToolbarGroup>
          <CopyPoemButton text={copyText} />
          {children === undefined ? null : <ToolbarButton asChild>{children}</ToolbarButton>}
        </ToolbarGroup>
        <ToolbarGroup>
          <ToolbarButton asChild>
            <Button
              size="icon"
              variant="subtle"
              onClick={() => stepFontScale(1)}
              aria-disabled={fontScale >= POEM_SCALE.font.max}
              aria-label={messages.toolbar.fontSizeIncrease}
            >
              <Icon icon={Plus} />
            </Button>
          </ToolbarButton>
          <ToolbarButton asChild>
            <Button
              size="icon"
              variant="subtle"
              onClick={() => stepFontScale(-1)}
              aria-disabled={fontScale <= POEM_SCALE.font.min}
              aria-label={messages.toolbar.fontSizeDecrease}
            >
              <Icon icon={Minus} />
            </Button>
          </ToolbarButton>
          <ToolbarButton asChild>
            <Button
              size="icon"
              variant="subtle"
              onClick={() => stepSpacingScale(-1)}
              aria-disabled={spacingScale <= POEM_SCALE.spacing.min}
              aria-label={messages.toolbar.spacingDecrease}
            >
              <Icon icon={ListChevronsDownUp} />
            </Button>
          </ToolbarButton>
          <ToolbarButton asChild>
            <Button
              size="icon"
              variant="subtle"
              onClick={() => stepSpacingScale(1)}
              aria-disabled={spacingScale >= POEM_SCALE.spacing.max}
              aria-label={messages.toolbar.spacingIncrease}
            >
              <Icon icon={ListChevronsUpDown} />
            </Button>
          </ToolbarButton>
          <ToolbarButton asChild>
            <Button
              size="icon"
              variant="subtle"
              pressed={!areDiacriticsShown}
              aria-label={messages.toolbar.hideDiacritics}
              onClick={onToggleDiacritics}
            >
              <Icon icon={RemoveFormatting} />
            </Button>
          </ToolbarButton>
        </ToolbarGroup>
      </Toolbar>
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </>
  );
}
