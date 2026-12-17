import { cn } from '@/lib/class-names';

import type { ComponentProps } from 'react';

export const OVERLAY_ARROW = { width: 14, height: 7, sideOffset: 6 } as const;

export function OverlayArrowMark({ className, ...props }: ComponentProps<'svg'>) {
  return (
    <svg
      {...props}
      viewBox="0 0 14 7"
      aria-hidden="true"
      className={cn('-translate-y-px overflow-visible fill-surface-raised', className)}
    >
      <path d="M0 0 7 7 14 0Z" />
      <path d="M0 0 7 7 14 0" className="fill-none dark:stroke-border" />
    </svg>
  );
}
