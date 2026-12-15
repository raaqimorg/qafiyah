import { Popover as PopoverPrimitive } from 'radix-ui';

import { cardVariants } from '@/components/ui/card';
import { cn } from '@/lib/utils';

import type * as React from 'react';

function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
  className,
  align = 'start',
  sideOffset = 4,
  collisionPadding = 8,
  inline = false,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & { readonly inline?: boolean }) {
  const content = (
    <PopoverPrimitive.Content
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        cardVariants({ variant: 'popover' }),
        'z-50 max-h-(--radix-popover-content-available-height) overflow-y-auto outline-hidden',
        className
      )}
      {...(inline ? { forceMount: true } : {})}
      {...props}
    />
  );
  return inline ? content : <PopoverPrimitive.Portal>{content}</PopoverPrimitive.Portal>;
}

export { Popover, PopoverContent, PopoverTrigger };
