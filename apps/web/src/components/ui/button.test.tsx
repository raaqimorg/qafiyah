import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Button, buttonVariants } from './button';

describe('buttonVariants', () => {
  it('shows hover and press on the plain variant by icon color alone, with no fill', () => {
    const plain = buttonVariants({ variant: 'plain' }).split(' ');
    expect(plain).toEqual(expect.arrayContaining(['text-text-subtle', 'hover:text-text']));
    expect(plain.filter((name) => name.includes('bg-'))).toEqual([]);
  });

  it('renders the filled default variant with accent background and layer-opacity hover', () => {
    expect(buttonVariants({ variant: 'default' })).toContain('bg-primary');
    expect(buttonVariants({ variant: 'default' })).toContain('text-surface');
    expect(buttonVariants({ variant: 'default' })).toContain('hover:opacity-90');
  });

  it('renders the quiet outline variant hovering to surface-hover, not accent', () => {
    const classes = buttonVariants({ variant: 'outline' });
    expect(classes).toContain('border-border');
    expect(classes).toContain('bg-surface');
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).not.toContain('hover:bg-primary');
  });

  it('renders the quiet ghost variant hovering to surface-hover, not accent', () => {
    const classes = buttonVariants({ variant: 'ghost' });
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).not.toContain('hover:bg-primary');
  });

  it('fills a pressed ghost or subtle button from its aria-pressed state, so the prop and the look never disagree', () => {
    for (const variant of ['ghost', 'subtle'] as const) {
      const classes = buttonVariants({ variant });
      expect(classes).toContain('aria-pressed:bg-surface-sunken');
      expect(classes).toContain('aria-pressed:text-text');
    }
  });

  it('never renders a shadow, since elevation is none', () => {
    for (const variant of ['default', 'outline', 'ghost', 'subtle'] as const) {
      const classes = buttonVariants({ variant });
      expect(classes).not.toMatch(/(?:^|\s)shadow(?:-\w+)?(?:\s|$)/);
    }
  });

  it('uses the shared focus-ring utility', () => {
    expect(buttonVariants({ variant: 'default' })).toContain('focus-ring');
  });

  it('sizes each button from the control height tokens', () => {
    expect(buttonVariants({ size: 'sm' })).toContain('h-control-sm');
    expect(buttonVariants({ size: 'md' })).toContain('h-control-md');
    expect(buttonVariants({ size: 'lg' })).toContain('h-control-lg');
  });

  it('defaults to the 44 px control with a medium icon', () => {
    const classes = buttonVariants();
    expect(classes).toContain('h-control-md');
    expect(classes).toContain('[&_svg]:size-(--icon-md)');
  });

  it('draws the toggle variant outlined, with a strong border while pressed or expanded', () => {
    const classes = buttonVariants({ variant: 'toggle' });
    expect(classes).toContain('border-border-strong');
    expect(classes).toContain('border-border');
    expect(classes).toContain('aria-pressed:border-text');
    expect(classes).toContain('aria-expanded:border-text');
  });

  it('outlines the outline and chip variants with the strong border, so the button edge reaches 3:1', () => {
    for (const variant of ['outline', 'chip'] as const) {
      expect(buttonVariants({ variant }).split(' ')).toContain('border-border-strong');
      expect(buttonVariants({ variant }).split(' ')).not.toContain('border-border');
    }
  });

  it('fills the chip variant with the accent when it marks the current page', () => {
    const classes = buttonVariants({ variant: 'chip' });
    expect(classes).toContain('aria-[current=page]:bg-primary');
    expect(classes).toContain('forced-colors:aria-[current=page]:bg-system-highlight');
  });

  it('outlines the destructive-outline variant in the danger color', () => {
    const classes = buttonVariants({ variant: 'destructive-outline' });
    expect(classes).toContain('border-danger');
    expect(classes).toContain('text-danger');
  });

  it('shows a pressed state on every variant', () => {
    for (const variant of [
      'default',
      'destructive-outline',
      'outline',
      'ghost',
      'subtle',
      'toggle',
      'chip',
    ] as const) {
      expect(buttonVariants({ variant })).toMatch(/(?:^|\s)active:/);
    }
  });

  it('sets its text with the type tokens', () => {
    expect(buttonVariants({ size: 'sm' })).toContain('text-micro');
    expect(buttonVariants({ size: 'md' })).toContain('text-caption');
  });
});

describe('buttonVariants class lists', () => {
  const variants = [
    'default',
    'destructive-outline',
    'outline',
    'ghost',
    'subtle',
    'toggle',
    'chip',
  ] as const;
  const sizes = ['sm', 'md', 'lg', 'icon'] as const;

  it('keeps the sorted class list of every variant and size pair', () => {
    const lists = Object.fromEntries(
      variants.flatMap((variant) =>
        sizes.map((size) => [
          `${variant}/${size}`,
          buttonVariants({ variant, size }).split(' ').sort(),
        ])
      )
    );
    expect(lists).toMatchInlineSnapshot(`
      {
        "chip/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-pressed",
          "aria-[current=page]:bg-primary",
          "aria-[current=page]:border-transparent",
          "aria-[current=page]:hover:bg-primary",
          "aria-[current=page]:text-surface",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-[current=page]:bg-system-highlight",
          "forced-colors:aria-[current=page]:forced-color-adjust-none",
          "forced-colors:aria-[current=page]:text-system-highlight-text",
          "gap-2",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "md:px-6",
          "md:text-body",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "text-text-muted",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "chip/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-[current=page]:bg-primary",
          "aria-[current=page]:border-transparent",
          "aria-[current=page]:hover:bg-primary",
          "aria-[current=page]:text-surface",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-[current=page]:bg-system-highlight",
          "forced-colors:aria-[current=page]:forced-color-adjust-none",
          "forced-colors:aria-[current=page]:text-system-highlight-text",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "md:px-6",
          "md:text-body",
          "px-6",
          "rounded-md",
          "text-caption",
          "text-text-muted",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "chip/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-[current=page]:bg-primary",
          "aria-[current=page]:border-transparent",
          "aria-[current=page]:hover:bg-primary",
          "aria-[current=page]:text-surface",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-[current=page]:bg-system-highlight",
          "forced-colors:aria-[current=page]:forced-color-adjust-none",
          "forced-colors:aria-[current=page]:text-system-highlight-text",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "md:px-6",
          "md:text-body",
          "px-4",
          "rounded-md",
          "text-caption",
          "text-text-muted",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "chip/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-[current=page]:bg-primary",
          "aria-[current=page]:border-transparent",
          "aria-[current=page]:hover:bg-primary",
          "aria-[current=page]:text-surface",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-[current=page]:bg-system-highlight",
          "forced-colors:aria-[current=page]:forced-color-adjust-none",
          "forced-colors:aria-[current=page]:text-system-highlight-text",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "md:px-6",
          "md:text-body",
          "px-3",
          "rounded-md",
          "text-micro",
          "text-text-muted",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "default/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:opacity-80",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-primary",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "hover:opacity-90",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "text-surface",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "default/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:opacity-80",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-primary",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-lg",
          "hover:opacity-90",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "text-surface",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "default/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:opacity-80",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-primary",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-md",
          "hover:opacity-90",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "text-surface",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "default/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:opacity-80",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-primary",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-sm",
          "hover:opacity-90",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-micro",
          "text-surface",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "destructive-outline/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-hover",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-danger",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "text-danger",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "destructive-outline/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-hover",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-danger",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "text-danger",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "destructive-outline/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-hover",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-danger",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "text-danger",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "destructive-outline/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-hover",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "border",
          "border-danger",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-danger",
          "text-micro",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "ghost/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "ghost/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "ghost/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "ghost/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-micro",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "outline/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-surface",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "outline/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-surface",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "outline/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-surface",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "outline/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "bg-surface",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-micro",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "subtle/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-pressed",
          "active:text-text",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "hover:bg-surface-hover",
          "hover:text-text",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "subtle/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "hover:text-text",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "subtle/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "hover:text-text",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "subtle/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-pressed:active:bg-surface-pressed",
          "aria-pressed:bg-surface-sunken",
          "aria-pressed:hover:bg-surface-hover",
          "aria-pressed:text-text",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-pressed:active:bg-system-highlight",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:hover:bg-system-highlight",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "hover:text-text",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-micro",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "toggle/icon": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "active:bg-surface-pressed",
          "active:text-text-muted",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-expanded:border-text",
          "aria-expanded:text-text",
          "aria-pressed:border-text",
          "aria-pressed:text-text",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-expanded:bg-system-highlight",
          "forced-colors:aria-expanded:forced-color-adjust-none",
          "forced-colors:aria-expanded:text-system-highlight-text",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "hover:bg-surface-hover",
          "hover:text-text-muted",
          "inline-flex",
          "items-center",
          "justify-center",
          "rounded-md",
          "shrink-0",
          "size-control-md",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "toggle/lg": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text-muted",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-expanded:border-text",
          "aria-expanded:text-text",
          "aria-pressed:border-text",
          "aria-pressed:text-text",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-expanded:bg-system-highlight",
          "forced-colors:aria-expanded:forced-color-adjust-none",
          "forced-colors:aria-expanded:text-system-highlight-text",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-lg",
          "hover:bg-surface-hover",
          "hover:text-text-muted",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-6",
          "rounded-md",
          "text-caption",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "toggle/md": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text-muted",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-expanded:border-text",
          "aria-expanded:text-text",
          "aria-pressed:border-text",
          "aria-pressed:text-text",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-expanded:bg-system-highlight",
          "forced-colors:aria-expanded:forced-color-adjust-none",
          "forced-colors:aria-expanded:text-system-highlight-text",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-md",
          "hover:bg-surface-hover",
          "hover:text-text-muted",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-4",
          "rounded-md",
          "text-caption",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
        "toggle/sm": [
          "[&_svg]:pointer-events-none",
          "[&_svg]:shrink-0",
          "[&_svg]:size-(--icon-md)",
          "active:bg-surface-pressed",
          "active:text-text-muted",
          "aria-disabled:opacity-50",
          "aria-disabled:pointer-events-none",
          "aria-expanded:border-text",
          "aria-expanded:text-text",
          "aria-pressed:border-text",
          "aria-pressed:text-text",
          "border",
          "border-border-strong",
          "disabled:opacity-50",
          "disabled:pointer-events-none",
          "focus-ring",
          "forced-colors:aria-expanded:bg-system-highlight",
          "forced-colors:aria-expanded:forced-color-adjust-none",
          "forced-colors:aria-expanded:text-system-highlight-text",
          "forced-colors:aria-pressed:bg-system-highlight",
          "forced-colors:aria-pressed:forced-color-adjust-none",
          "forced-colors:aria-pressed:text-system-highlight-text",
          "gap-2",
          "h-control-sm",
          "hover:bg-surface-hover",
          "hover:text-text-muted",
          "inline-flex",
          "items-center",
          "justify-center",
          "px-3",
          "rounded-md",
          "text-micro",
          "text-text-subtle",
          "transition-colors",
          "whitespace-nowrap",
        ],
      }
    `);
  });
});

describe('buttonVariants icon size', () => {
  it('keeps an icon button a 44 px square with a hover fill and the focus ring', () => {
    const classes = buttonVariants({ variant: 'subtle', size: 'icon' }).split(' ');
    expect(classes).toContain('size-control-md');
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).toContain('active:bg-surface-pressed');
    expect(classes).toContain('focus-ring');
    expect(classes).not.toContain('px-4');
  });

  it('leaves the icon its own size in an icon button', () => {
    expect(buttonVariants({ size: 'icon' })).not.toContain('[&_svg]:size-(--icon-md)');
    expect(buttonVariants({ size: 'md' })).toContain('[&_svg]:size-(--icon-md)');
  });
});

describe('Button variants', () => {
  it('offers only the variants the site uses', () => {
    const source = readFileSync(fileURLToPath(new URL('./button.tsx', import.meta.url)), 'utf8');
    for (const unused of ['destructive:', 'secondary:', 'link:', 'pressed: {']) {
      expect(source).not.toContain(unused);
    }
  });
});

describe('Button source', () => {
  it('defines the pressed forced-colors block and the label icon size once', () => {
    const source = readFileSync(fileURLToPath(new URL('./button.tsx', import.meta.url)), 'utf8');
    const count = (text: string): number => source.split(text).length - 1;
    expect(count('forced-colors:aria-pressed:forced-color-adjust-none')).toBe(1);
    expect(count('aria-pressed:bg-surface-sunken')).toBe(1);
    expect(count('[&_svg]:size-(--icon-md)')).toBe(1);
  });
});

describe('Button', () => {
  it('marks a pressed toggle for assistive technology and fills it', () => {
    const html = renderToStaticMarkup(
      <Button variant="subtle" size="icon" aria-label="x" pressed />
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed:bg-surface-sunken');
  });

  it('marks a released toggle as not pressed', () => {
    const html = renderToStaticMarkup(<Button size="icon" aria-label="x" pressed={false} />);
    expect(html).toContain('aria-pressed="false"');
  });

  it('is a plain action button unless told otherwise', () => {
    const html = renderToStaticMarkup(<Button size="icon" aria-label="x" />);
    expect(html).not.toContain('aria-pressed');
    expect(html).toContain('type="button"');
  });

  it('keeps a submit type when given one', () => {
    expect(renderToStaticMarkup(<Button type="submit">Go</Button>)).toContain('type="submit"');
  });

  it('lets a long label wrap while keeping the size as the minimum height', () => {
    for (const [size, min] of [
      ['md', 'min-h-control-md'],
      ['lg', 'min-h-control-lg'],
    ] as const) {
      const classes = buttonVariants({ size, wrap: true }).split(' ');
      expect(classes).toEqual(
        expect.arrayContaining(['h-auto', min, 'whitespace-normal', 'py-2', 'text-center'])
      );
      expect(classes).not.toContain(`h-control-${size}`);
      expect(classes).not.toContain('whitespace-nowrap');
    }
  });

  it('writes the wrap override in one place, not at each call site', () => {
    const read = (path: string) =>
      readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    for (const path of [
      '../../pages/404.astro',
      '../../pages/500.astro',
      '../../pages/login.astro',
      '../prose/developers/ar.astro',
      '../prose/developers/en.astro',
      '../../lib/constants/design-tokens.ts',
    ]) {
      expect(read(path)).not.toContain('whitespace-normal');
    }
  });
});
