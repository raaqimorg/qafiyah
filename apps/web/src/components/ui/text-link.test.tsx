import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { INLINE_LINK } from '@/lib/constants/design-tokens';

import { TextLink, textLinkVariants } from './text-link';

describe('textLinkVariants', () => {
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
});
