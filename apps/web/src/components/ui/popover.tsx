import { Popover as PopoverPrimitive } from 'radix-ui';

import { cardVariants } from '@/components/ui/card';
import { OVERLAY_ARROW, OverlayArrowMark } from '@/components/ui/overlay-arrow';
import { cn } from '@/lib/class-names';

import type * as React from 'react';

function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
  className,
  children,
  align = 'start',
  arrow = false,
  sideOffset = arrow ? OVERLAY_ARROW.sideOffset : 4,
  collisionPadding = 8,
  inline = false,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & {
  readonly inline?: boolean;
  readonly arrow?: boolean;
}) {
  const content = (
    <PopoverPrimitive.Content
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        cardVariants({ variant: 'popover' }),
        'z-50 max-h-(--radix-popover-content-available-height) outline-hidden',
        arrow ? 'flex flex-col' : 'overflow-y-auto',
        className
      )}
      {...(inline ? { forceMount: true } : {})}
      {...props}
    >
      {arrow ? (
        <>
          <div className="min-h-0 overflow-y-auto">{children}</div>
          <PopoverPrimitive.Arrow
            data-slot="popover-arrow"
            width={OVERLAY_ARROW.width}
            height={OVERLAY_ARROW.height}
            asChild
          >
            <OverlayArrowMark />
          </PopoverPrimitive.Arrow>
        </>
      ) : (
        children
      )}
    </PopoverPrimitive.Content>
  );
  return inline ? content : <PopoverPrimitive.Portal>{content}</PopoverPrimitive.Portal>;
}

export { Popover, PopoverContent, PopoverTrigger };
