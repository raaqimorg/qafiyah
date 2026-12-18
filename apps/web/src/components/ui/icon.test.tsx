import { Share2 } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BRAND_MARKS } from './brand-marks';
import { Icon, iconVariants } from './icon';

describe('iconVariants', () => {
  it('maps each size to its icon token', () => {
    expect(iconVariants({ size: 'xs' })).toContain('size-(--icon-xs)');
    expect(iconVariants({ size: 'sm' })).toContain('size-(--icon-sm)');
    expect(iconVariants({ size: 'md' })).toContain('size-(--icon-md)');
    expect(iconVariants({ size: 'lg' })).toContain('size-(--icon-lg)');
  });

  it('defaults to the medium size', () => {
    expect(iconVariants()).toContain('size-(--icon-md)');
  });
});

describe('icon sizes', () => {
  it('defines the extra small icon token for marks inside a checkbox', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../../styles/globals.css', import.meta.url), 'utf8');
    expect(css).toContain('--icon-xs: 0.75rem;');
  });
});

describe('Icon', () => {
  it('renders a decorative icon with the shared stroke width', () => {
    const html = renderToStaticMarkup(<Icon icon={Share2} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke-width="1.75"');
    expect(html).toContain('size-(--icon-md)');
  });
});

describe('Icon opticalScale', () => {
  it('shrinks a glyph that fills its grid and keeps the shared stroke weight', () => {
    const html = renderToStaticMarkup(<Icon icon={Share2} opticalScale={0.8} />);
    expect(html).toContain('stroke-width="2.1875"');
    expect(html).toContain('scale:0.8');
  });
});

describe('brand marks', () => {
  it('render through Icon at a token size, hidden from screen readers', () => {
    for (const mark of Object.values(BRAND_MARKS)) {
      const html = renderToStaticMarkup(<Icon icon={mark} size="md" />);
      expect(html).toMatch(/^<svg[^>]*aria-hidden="true"/);
      expect(html).toContain('size-(--icon-md)');
    }
  });

  it('keep the colors of the Google mark', () => {
    expect(renderToStaticMarkup(<Icon icon={BRAND_MARKS.google} />)).toContain('#4285F4');
  });
});
