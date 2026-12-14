import { describe, expect, it } from 'vitest';

import { badgeVariants } from './badge';

describe('badgeVariants', () => {
  it('is a label, not a control: no hover, press, or focus styles in any variant', () => {
    for (const variant of [
      'default',
      'secondary',
      'destructive',
      'outline',
      'highlight',
    ] as const) {
      expect(badgeVariants({ variant })).not.toMatch(/hover:|active:|focus-ring/);
    }
  });

  it('fills the highlight variant for a callout such as best value', () => {
    const classes = badgeVariants({ variant: 'highlight' });
    expect(classes).toContain('bg-highlight');
    expect(classes).toContain('text-surface');
  });

  it('renders the outline variant in the canonical text token', () => {
    expect(badgeVariants({ variant: 'outline' })).toContain('text-text');
  });

  it('never renders a shadow, since elevation is none', () => {
    for (const variant of ['default', 'secondary', 'destructive', 'outline'] as const) {
      const classes = badgeVariants({ variant });
      expect(classes).not.toMatch(/(?:^|\s)shadow(?:-\w+)?(?:\s|$)/);
    }
  });

  it('is a small metadata label: outlined at radius sm, never filled', () => {
    const outline = badgeVariants({ variant: 'outline' });
    expect(outline).toContain('rounded-sm');
    expect(outline).not.toContain('rounded-md');
    expect(outline).not.toMatch(/\bbg-/);
  });
});
