import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';

import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/class-names';

import type * as React from 'react';

function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn('flex size-full flex-col overflow-hidden text-text', className)}
      {...props}
    />
  );
}

function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex min-h-control-md items-center gap-2 border-b border-border px-3"
    >
      <Icon icon={Search} size="sm" className="text-text-subtle" />
      <CommandPrimitive.Input
        data-slot="command-input"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={cn(
          'min-h-control-md min-w-0 flex-1 bg-transparent text-caption outline-hidden placeholder:text-text-subtle',
          className
        )}
        {...props}
      />
    </div>
  );
}

function CommandList({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn('max-h-60 scroll-py-1 overflow-x-hidden overflow-y-auto p-1', className)}
      {...props}
    />
  );
}

function CommandEmpty(props: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className="px-2 py-4 text-center text-caption text-text-muted"
      {...props}
    />
  );
}

function CommandItem({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        'relative flex min-h-control-md cursor-pointer items-center gap-2 rounded-md px-2 text-caption outline-hidden select-none active:bg-surface-pressed data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-surface-hover',
        className
      )}
      {...props}
    />
  );
}

export { Command, CommandEmpty, CommandInput, CommandItem, CommandList };
