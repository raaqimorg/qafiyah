'use client';

import { Toolbar as ToolbarPrimitive } from 'radix-ui';
import * as React from 'react';

import { cn } from '@/lib/utils';

type ToolbarProps = {
  readonly 'aria-label': string;
  readonly dir: 'rtl' | 'ltr';
  readonly className?: string;
  readonly children: React.ReactNode;
};

function Toolbar({ 'aria-label': label, dir, className, children }: ToolbarProps) {
  return (
    <ToolbarPrimitive.Root
      aria-label={label}
      dir={dir}
      orientation="horizontal"
      className={cn(
        'relative inline-flex flex-wrap items-center justify-center gap-y-1 select-none',
        className
      )}
    >
      {React.Children.map(children, (group, index) => (
        <>
          {index > 0 && (
            <ToolbarPrimitive.Separator
              data-toolbar-divider
              className="mx-1 hidden h-6 w-px bg-border sm:block"
            />
          )}
          {group}
        </>
      ))}
    </ToolbarPrimitive.Root>
  );
}

function ToolbarGroup({ children }: { readonly children: React.ReactNode }) {
  return <div className="contents sm:flex sm:items-center">{children}</div>;
}

const ToolbarButton = ToolbarPrimitive.Button;

export { Toolbar, ToolbarButton, ToolbarGroup };
