'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';

const ITEM_SELECTOR = 'button:not([disabled]), a[href]';

function nextToolbarIndex(current: number, count: number, key: string, dir: 'rtl' | 'ltr'): number {
  const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === forward) return (current + 1) % count;
  if (key === backward) return (current - 1 + count) % count;
  return current;
}

function toolbarItems(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
}

function setActiveItem(items: HTMLElement[], active: HTMLElement | undefined) {
  for (const item of items) item.tabIndex = item === active ? 0 : -1;
}

type ToolbarProps = {
  readonly 'aria-label': string;
  readonly className?: string;
  readonly children: React.ReactNode;
};

function Toolbar({ 'aria-label': label, className, children }: ToolbarProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = toolbarItems(root);
    setActiveItem(items, items[0]);
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const root = ref.current;
    if (!root) return;
    const items = toolbarItems(root);
    const active = document.activeElement;
    const current = active instanceof HTMLElement ? items.indexOf(active) : -1;
    if (current === -1) return;
    const dir = getComputedStyle(root).direction === 'rtl' ? 'rtl' : 'ltr';
    const next = nextToolbarIndex(current, items.length, event.key, dir);
    if (next === current) return;
    event.preventDefault();
    setActiveItem(items, items[next]);
    items[next]?.focus();
  };

  const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const root = ref.current;
    if (!root) return;
    const items = toolbarItems(root);
    if (items.includes(event.target)) setActiveItem(items, event.target);
  };

  return (
    <div
      ref={ref}
      role="toolbar"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      className={cn(
        'relative inline-flex flex-wrap items-center justify-center gap-y-1 rounded-lg border border-border bg-surface-raised p-1 select-none',
        className
      )}
    >
      {React.Children.map(children, (group, index) => (
        <>
          {index > 0 && (
            <span
              aria-hidden="true"
              data-toolbar-divider
              className="mx-1 hidden h-6 w-px bg-border sm:block"
            />
          )}
          {group}
        </>
      ))}
    </div>
  );
}

function ToolbarGroup({ children }: { readonly children: React.ReactNode }) {
  return <div className="contents sm:flex sm:items-center">{children}</div>;
}

export { nextToolbarIndex, Toolbar, ToolbarGroup };
