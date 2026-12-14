import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { IconButton, iconButtonVariants } from './icon-button';

describe('iconButtonVariants', () => {
  it('keeps every icon button a 44 px square with a hover fill and the focus ring', () => {
    const classes = iconButtonVariants();
    expect(classes).toContain('size-control-md');
    expect(classes).toContain('hover:bg-surface-hover');
    expect(classes).toContain('focus-ring');
    expect(classes).not.toContain('min-w-9');
  });

  it('draws a visible border in the outline variant', () => {
    expect(iconButtonVariants({ variant: 'outline' })).toContain('border-border');
  });
});

describe('IconButton', () => {
  it('marks a pressed toggle for assistive technology and fills it', () => {
    const html = renderToStaticMarkup(<IconButton aria-label="x" pressed />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('bg-surface-sunken');
  });

  it('marks a released toggle as not pressed', () => {
    const html = renderToStaticMarkup(<IconButton aria-label="x" pressed={false} />);
    expect(html).toContain('aria-pressed="false"');
  });

  it('leaves aria-pressed off a plain action button', () => {
    const html = renderToStaticMarkup(<IconButton aria-label="x" />);
    expect(html).not.toContain('aria-pressed');
    expect(html).toContain('type="button"');
  });

  it('fills the button with the pressed surface while pressed', () => {
    expect(iconButtonVariants()).toContain('active:bg-surface-pressed');
  });
});
