import { describe, expect, it } from 'vitest';

import { Badge, badgeVariants } from './badge';

describe('badgeVariants', () => {
  it('is a label, not a control: no hover, press, or focus styles of its own in any variant', () => {
    for (const variant of ['outline', 'brand'] as const) {
      expect(badgeVariants({ variant })).not.toMatch(/(?<!group-)(hover:|active:)|focus-ring/);
    }
  });

  it('fills the highlight variant for a callout such as best value', () => {
    const classes = badgeVariants({ variant: 'brand' });
    expect(classes).toContain('bg-brand');
    expect(classes).toContain('text-surface');
  });

  it('renders the outline variant as a quiet metadata tag, so callers add no color', () => {
    const classes = badgeVariants({ variant: 'outline' }).split(' ');
    expect(classes).toContain('text-text-subtle');
    expect(classes).toContain('border-border');
    expect(classes).toContain('shrink-0');
  });

  it('stays inside its row: a long name wraps instead of running past the card', () => {
    for (const variant of ['outline', 'brand'] as const) {
      const classes = badgeVariants({ variant }).split(' ');
      expect(classes).toContain('max-w-full');
      expect(classes).toContain('wrap-anywhere');
    }
  });

  it('defaults to the outline tag', () => {
    expect(badgeVariants()).toBe(badgeVariants({ variant: 'outline' }));
  });

  it('never renders a shadow, since elevation is none', () => {
    for (const variant of ['outline', 'brand'] as const) {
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

describe('Badge call sites', () => {
  it('take the tag look from the variant, never from a className override', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = new URL('../..', import.meta.url).pathname;
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.(tsx|astro)$/.test(file) && !file.includes('.test.')
    );
    const overrides = files.filter((file) =>
      /<Badge\b[^>]*className=/.test(readFileSync(join(root, file), 'utf8'))
    );
    expect(overrides).toEqual([]);
  });

  it('tag the poet era in search results the same way as on list cards', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(
      new URL('../search/result-cards.tsx', import.meta.url).pathname,
      'utf8'
    );
    const poetCard = source.slice(source.indexOf('export function PoetCard'));
    expect(poetCard).toMatch(/<Badge[^>]*>\s*\{era\.name\}/);
  });
});

describe('Badge', () => {
  it('renders a span, so it is valid inside any parent that takes only phrasing content', () => {
    expect(Badge({ children: 'x' }).type).toBe('span');
  });

  it('takes no class override, so every badge looks the same', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./badge.tsx', import.meta.url), 'utf8');
    expect(source).toContain("Omit<React.HTMLAttributes<HTMLSpanElement>, 'className'>");
    const plans = readFileSync(
      new URL('../prose/sponsorship/package-list.astro', import.meta.url),
      'utf8'
    );
    expect(plans).not.toMatch(/cn\(badgeVariants/);
  });

  it('darkens its outline text while the card that holds it is pressed, so it keeps 4.5:1', () => {
    expect(badgeVariants({ variant: 'outline' })).toContain('group-active:text-text-muted');
  });
});
