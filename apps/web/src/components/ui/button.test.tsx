import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Button, buttonVariants } from './button';

describe('buttonVariants', () => {
  it('renders the filled default variant with accent background and layer-opacity hover', () => {
    expect(buttonVariants({ variant: 'default' })).toContain('bg-accent');
    expect(buttonVariants({ variant: 'default' })).toContain('text-surface');
    expect(buttonVariants({ variant: 'default' })).toContain('hover:opacity-90');
  });

  it('renders the quiet outline variant hovering to surface-hover, not accent', () => {
    const classes = buttonVariants({ variant: 'outline' });
    expect(classes).toContain('border-border');
    expect(classes).toContain('bg-surface');
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).not.toContain('hover:bg-accent');
  });

  it('renders the quiet ghost variant hovering to surface-hover, not accent', () => {
    const classes = buttonVariants({ variant: 'ghost' });
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).not.toContain('hover:bg-accent');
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
    expect(classes).toContain('aria-[current=page]:bg-accent');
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
});
