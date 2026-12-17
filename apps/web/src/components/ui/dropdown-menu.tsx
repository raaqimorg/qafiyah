import { Check } from 'lucide-react';
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui';

import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { OVERLAY_ARROW, OverlayArrowMark } from '@/components/ui/overlay-arrow';
import { cn } from '@/lib/class-names';

import type * as React from 'react';

function DropdownMenu(props: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

function DropdownMenuTrigger(props: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  return <DropdownMenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuContent({
  className,
  children,
  align = 'start',
  arrow = false,
  sideOffset = arrow ? OVERLAY_ARROW.sideOffset : 4,
  collisionPadding = 8,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & { readonly arrow?: boolean }) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          cardVariants({ variant: 'popover' }),
          'z-50 max-h-(--radix-dropdown-menu-content-available-height) p-1 outline-hidden',
          arrow ? 'flex flex-col' : 'overflow-y-auto',
          className
        )}
        {...props}
      >
        {arrow ? (
          <>
            <div className="min-h-0 overflow-y-auto">{children}</div>
            <DropdownMenuPrimitive.Arrow
              data-slot="dropdown-menu-arrow"
              width={OVERLAY_ARROW.width}
              height={OVERLAY_ARROW.height}
              asChild
            >
              <OverlayArrowMark />
            </DropdownMenuPrimitive.Arrow>
          </>
        ) : (
          children
        )}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuRadioGroup(
  props: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>
) {
  return <DropdownMenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />;
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        'relative flex min-h-control-md cursor-default items-center gap-2 rounded-sm ps-8 pe-3 text-text-muted outline-hidden select-none active:bg-surface-pressed data-highlighted:bg-surface-hover data-highlighted:text-text data-[state=checked]:text-text',
        className
      )}
      {...props}
    >
      <span className="absolute start-2.5 flex items-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <Icon icon={Check} size="sm" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
};
