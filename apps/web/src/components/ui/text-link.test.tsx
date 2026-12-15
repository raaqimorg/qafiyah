import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { INLINE_LINK } from '@/lib/constants/design-tokens';
import { cn } from '@/lib/utils';

import { TextLink, textLinkVariants } from './text-link';

describe('textLinkVariants', () => {
  it('breaks a long address inside running text instead of leaving the screen', () => {
    for (const variant of ['inline', 'quiet', 'subtle'] as const) {
      expect(textLinkVariants({ variant }).split(' ')).toContain('wrap-anywhere');
    }
  });

  it('draws the inline link underlined in the highlight color with the focus ring', () => {
    const classes = textLinkVariants();
    expect(classes).toContain('underline');
    expect(classes).toContain('text-highlight');
    expect(classes).toContain('focus-ring');
  });

  it('extends the hit area to 44 px on a touch screen without moving the line', () => {
    for (const variant of ['inline', 'quiet'] as const) {
      const classes = textLinkVariants({ variant });
      expect(classes).toContain('relative');
      expect(classes).toContain('pointer-coarse:before:absolute');
      expect(classes).toContain('pointer-coarse:before:-inset-y-3.5');
    }
  });

  it('widens the touch hit area of a short link to 44 px, centered on the word', () => {
    const classes = textLinkVariants({ variant: 'quiet' });
    expect(classes).toContain('pointer-coarse:before:min-w-control-md');
    expect(classes).toContain('pointer-coarse:before:w-full');
    expect(classes).toContain('pointer-coarse:before:left-1/2');
    expect(classes).toContain('pointer-coarse:before:-translate-x-1/2');
    expect(classes).not.toContain('pointer-coarse:before:inset-x-0');
  });

  it('keeps the quiet link in the surrounding color until hover', () => {
    const classes = textLinkVariants({ variant: 'quiet' });
    expect(classes).toContain('hover:underline');
    expect(classes).not.toContain('text-highlight');
  });

  it('is the class the shared INLINE_LINK constant uses', () => {
    expect(INLINE_LINK).toBe(textLinkVariants());
  });
});

describe('TextLink', () => {
  it('renders an anchor with its href and the link classes', () => {
    const html = renderToStaticMarkup(<TextLink href="/poets">Poets</TextLink>);
    expect(html).toContain('href="/poets"');
    expect(html).toContain('pointer-coarse:before:-inset-y-3.5');
  });

  it('dims both link variants while pressed', () => {
    expect(textLinkVariants({ variant: 'inline' })).toContain('active:opacity-70');
    expect(textLinkVariants({ variant: 'quiet' })).toContain('active:opacity-70');
  });

  describe('textLinkVariants nav and menu', () => {
    it('gives nav links a 44 px box and no extra touch overlay', () => {
      const classes = textLinkVariants({ variant: 'nav' });
      expect(classes).toContain('min-h-control-md');
      expect(classes).toContain('min-w-control-md');
      expect(classes).not.toContain('pointer-coarse:before');
    });

    it('marks the current page the same way in the nav and the menu', () => {
      for (const variant of ['nav', 'menu'] as const) {
        expect(textLinkVariants({ variant })).toContain('aria-[current=page]:decoration-highlight');
      }
    });
  });

  it('draws the subtle variant underlined in the subtle color, with the touch hit area', () => {
    const classes = textLinkVariants({ variant: 'subtle' });
    expect(classes).toContain('text-text-subtle');
    expect(classes).toContain('underline');
    expect(classes).toContain('pointer-coarse:before:-inset-y-3.5');
  });
});

describe('textLinkVariants tone', () => {
  const VARIANTS = ['inline', 'quiet', 'subtle', 'nav', 'menu'] as const;

  it('replaces the color of the variant with the muted color and keeps the hover', () => {
    const classes = cn(textLinkVariants({ variant: 'inline', tone: 'muted' }));
    expect(classes).toContain('text-text-muted');
    expect(classes).toContain('hover:text-text');
    expect(classes).not.toContain('text-highlight');
  });

  it('replaces the subtle color with the danger color and leaves the hover of the subtle variant', () => {
    const classes = cn(textLinkVariants({ variant: 'subtle', tone: 'danger' }));
    expect(classes).toContain('text-danger');
    expect(classes).not.toContain('text-text-subtle');
    expect(classes).toContain('hover:text-text');
  });

  it('inherits the surrounding color for the current tone', () => {
    const classes = cn(textLinkVariants({ variant: 'inline', tone: 'current' }));
    expect(classes).toContain('text-inherit');
    expect(classes).not.toContain('text-highlight');
  });

  it('lets a tone win over the color of every variant', () => {
    for (const variant of VARIANTS) {
      const classes = cn(textLinkVariants({ variant, tone: 'danger' })).split(' ');
      const colors = classes.filter((name) =>
        /^text-(highlight|text|text-muted|text-subtle|danger|inherit)$/.test(name)
      );
      expect(colors).toEqual(['text-danger']);
    }
  });

  it('keeps the hover color of the variant under every tone', () => {
    for (const tone of ['muted', 'danger', 'current'] as const) {
      expect(cn(textLinkVariants({ variant: 'nav', tone }))).toContain('hover:text-text');
    }
  });

  it('leaves the output of each variant unchanged without a tone', () => {
    for (const variant of VARIANTS) {
      expect(textLinkVariants({ variant })).toBe(cn(textLinkVariants({ variant })));
    }
  });

  it('applies the tone through the component', () => {
    const html = renderToStaticMarkup(
      <TextLink href="/x" tone="danger">
        x
      </TextLink>
    );
    expect(html).toContain('text-danger');
    expect(html).not.toContain('text-highlight');
  });
});
