import { Share2 } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BRAND_MARKS } from './brand-marks';
import { Icon, iconVariants } from './icon';

describe('iconVariants', () => {
  it('maps each size to its icon token', () => {
    expect(iconVariants({ size: 'sm' })).toContain('size-(--icon-sm)');
    expect(iconVariants({ size: 'md' })).toContain('size-(--icon-md)');
    expect(iconVariants({ size: 'lg' })).toContain('size-(--icon-lg)');
  });

  it('defaults to the medium size', () => {
    expect(iconVariants()).toContain('size-(--icon-md)');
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
