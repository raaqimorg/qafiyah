import { describe, expect, it } from 'vitest';

import { chipVariants } from './chip';

describe('chipVariants', () => {
  it('keeps every chip at least 44 px tall with the shared focus ring', () => {
    const classes = chipVariants();
    expect(classes).toContain('min-h-control-md');
    expect(classes).toContain('rounded-md');
    expect(classes).toContain('focus-ring');
  });

  it('fills the selected chip with the accent and keeps it visible in forced colors', () => {
    const classes = chipVariants({ selected: true });
    expect(classes).toContain('bg-accent');
    expect(classes).toContain('forced-colors:bg-[Highlight]');
  });

  it('draws an idle chip with a border and a hover fill', () => {
    const classes = chipVariants({ selected: false });
    expect(classes).toContain('border-border');
    expect(classes).toContain('hover:bg-surface-hover');
  });
});
