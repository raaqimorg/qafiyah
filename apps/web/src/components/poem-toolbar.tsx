'use client';

import {
  Check,
  Copy,
  Eraser,
  ListChevronsDownUp,
  ListChevronsUpDown,
  Minus,
  Plus,
  SunMoon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Toolbar, ToolbarGroup } from '@/components/ui/toolbar';
import { captureEvent } from '@/lib/analytics/capture-event';
import { useMessages } from '@/lib/i18n/messages-context';
import { POEM_SCALE, stepScale } from '@/lib/poem-scale';
import { toggleTheme } from '@/lib/settings/theme-actions';
import { cn } from '@/lib/utils';

const STEP_BUTTON = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';
const COPY_STATUS_MS = { copied: 2000, failed: 5000 } as const;

type CopyStatus = 'idle' | keyof typeof COPY_STATUS_MS;

function CopyPoemButton({ text }: { readonly text: string }) {
  const messages = useMessages();
  const [status, setStatus] = useState<CopyStatus>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timeout = window.setTimeout(() => setStatus('idle'), COPY_STATUS_MS[status]);
    return () => window.clearTimeout(timeout);
  }, [status]);
  const statusText = {
    idle: '',
    copied: messages.toolbar.poemCopied,
    failed: messages.toolbar.copyFailed,
  }[status];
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
    <div className="relative">
      <Button
        size="icon"
        variant="subtle"
        onClick={() => {
          void handleCopy();
        }}
        aria-label={status === 'copied' ? messages.toolbar.poemCopied : messages.toolbar.copyPoem}
      >
        {status === 'copied' ? <Icon icon={Check} /> : <Icon icon={Copy} />}
      </Button>
      <span
        role="status"
        className={
          status === 'failed'
            ? cn(
                cardVariants({ variant: 'popover' }),
                'absolute start-0 top-full z-10 px-2 py-1 text-xxs whitespace-nowrap text-text'
              )
            : 'sr-only'
        }
      >
        {statusText}
      </span>
    </div>
  );
}

type PoemToolbarProps = {
  readonly fontScale: number;
  readonly spacingScale: number;
  readonly spacingMin: number;
  readonly showTashkeel: boolean;
  readonly copyText: string;
  readonly onFontScaleChange: (scale: number) => void;
  readonly onSpacingScaleChange: (scale: number) => void;
  readonly onToggleTashkeel: () => void;
  readonly children?: ReactNode;
};

export function PoemToolbar({
  fontScale,
  spacingScale,
  spacingMin,
  showTashkeel,
  copyText,
  onFontScaleChange,
  onSpacingScaleChange,
  onToggleTashkeel,
  children,
}: PoemToolbarProps) {
  const messages = useMessages();
  const spacingRange = { ...POEM_SCALE.spacing, min: spacingMin };
  const stepFontScale = (direction: 1 | -1) => {
    const next = stepScale(fontScale, direction, POEM_SCALE.font);
    if (next === fontScale) return;
    onFontScaleChange(next);
    captureEvent('setting_changed', { setting: 'poem_font_scale', value: next });
  };
  const stepSpacingScale = (direction: 1 | -1) => {
    const next = stepScale(spacingScale, direction, spacingRange);
    if (next === spacingScale) return;
    onSpacingScaleChange(next);
    captureEvent('setting_changed', { setting: 'poem_spacing_scale', value: next });
  };
  return (
    <Toolbar aria-label={messages.toolbar.label} className="grid grid-cols-4 sm:inline-flex">
      <ToolbarGroup>
        <CopyPoemButton text={copyText} />
        {children}
      </ToolbarGroup>
      <ToolbarGroup>
        <Button
          size="icon"
          variant="subtle"
          onClick={() => stepFontScale(1)}
          aria-disabled={fontScale >= POEM_SCALE.font.max}
          aria-label={messages.toolbar.fontSizeIncrease}
          className={STEP_BUTTON}
        >
          <Icon icon={Plus} />
        </Button>
        <Button
          size="icon"
          variant="subtle"
          onClick={() => stepFontScale(-1)}
          aria-disabled={fontScale <= POEM_SCALE.font.min}
          aria-label={messages.toolbar.fontSizeDecrease}
          className={STEP_BUTTON}
        >
          <Icon icon={Minus} />
        </Button>
        <Button
          size="icon"
          variant="subtle"
          onClick={() => stepSpacingScale(-1)}
          aria-disabled={spacingScale <= spacingMin}
          aria-label={messages.toolbar.spacingDecrease}
          className={STEP_BUTTON}
        >
          <Icon icon={ListChevronsDownUp} />
        </Button>
        <Button
          size="icon"
          variant="subtle"
          onClick={() => stepSpacingScale(1)}
          aria-disabled={spacingScale >= POEM_SCALE.spacing.max}
          aria-label={messages.toolbar.spacingIncrease}
          className={STEP_BUTTON}
        >
          <Icon icon={ListChevronsUpDown} />
        </Button>
      </ToolbarGroup>
      <ToolbarGroup>
        <Button
          size="icon"
          variant="subtle"
          pressed={!showTashkeel}
          aria-label={messages.toolbar.hideTashkeel}
          onClick={onToggleTashkeel}
        >
          <Icon icon={Eraser} />
        </Button>
        <Button
          size="icon"
          variant="subtle"
          onClick={toggleTheme}
          aria-label={messages.toolbar.toggleTheme}
        >
          <Icon icon={SunMoon} />
        </Button>
      </ToolbarGroup>
    </Toolbar>
  );
}
