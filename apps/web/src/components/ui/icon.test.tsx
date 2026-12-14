import { Share2 } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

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
