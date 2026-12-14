'use client';

import { Share2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { useMessages } from '@/lib/i18n/messages-context';

type QuoteShareButtonProps = {
  readonly top: number;
  readonly onShare: () => void;
};

export function QuoteShareButton({ top, onShare }: QuoteShareButtonProps) {
  const messages = useMessages();
  return (
    <Button
      type="button"
      size="sm"
      aria-haspopup="dialog"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onShare}
      style={{ top }}
      className="absolute inset-x-0 z-10 mx-auto mt-2 w-fit shadow-overlay select-none motion-safe:transition-opacity motion-safe:duration-fast motion-safe:starting:opacity-0"
    >
      <Icon icon={Share2} />
      {messages.share.quote}
    </Button>
  );
}
