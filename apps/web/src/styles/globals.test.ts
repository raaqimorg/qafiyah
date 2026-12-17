import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { SITE_THEME_COLOR_DARK_HEX, SITE_THEME_COLOR_HEX } from '@/lib/seo/site';

const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8');

describe('globals.css design tokens', () => {
  it('defines the control heights, containers, and icon sizes', () => {
    expect(css).toContain('--spacing-control-sm: 2.25rem');
    expect(css).toContain('--spacing-control-md: 2.75rem');
    expect(css).toContain('--spacing-control-lg: 3rem');
    expect(css).toContain('--container-reading: 48rem');
    expect(css).toContain('--container-wide: 75rem');
    expect(css).toMatch(/--icon-sm:\s*1rem/);
    expect(css).toMatch(/--icon-md:\s*1\.125rem/);
    expect(css).toMatch(/--icon-md:\s*1\.25rem/);
    expect(css).toMatch(/--icon-lg:\s*1\.5rem/);
  });

  it('sets Arabic text inside an English page in the Arabic verse font', () => {
    expect(css).toMatch(/:lang\(ar\)\s*\{[^}]*--poem-font:\s*"KFGQPC Uthman Taha Naskh", serif/);
  });

  it('grows the small control to 44 px on a coarse pointer', () => {
    expect(css).toMatch(/@media \(pointer: coarse\)\s*\{[^}]*--spacing-control-sm: 2\.75rem/);
  });

  it('keeps the page gutter at 3rem or less on every screen', () => {
    const gutters = [...css.matchAll(/--gutter:\s*([\d.]+)rem/g)].map((m) => Number(m[1]));
    expect(gutters.length).toBeGreaterThan(0);
    expect(Math.max(...gutters)).toBeLessThanOrEqual(3);
  });

  it('stops the sponsor beam under reduced motion', () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*sponsor-beam[^@]*animation: none/
    );
  });

  it('draws the focus ring 2 px wide', () => {
    expect(css).toMatch(/@utility focus-ring \{[^}]*ring-2 ring-text/);
  });

  it('defines a strong border for input boundaries in both modes', () => {
    expect(css).toContain('--color-border-strong: var(--border-strong)');
    expect(css).toMatch(/--border-strong: #898582/);
    expect(css).toMatch(/--border-strong: #6f6b68/);
  });

  it('caps prose at 34rem, about 75 Arabic characters a line', () => {
    expect(css).toContain('--container-prose: 34rem');
    expect(css).toContain('--prose-leading: 1.8;');
  });

  it('gives pages that are not Arabic a standard English type scale, and keeps the Arabic one', () => {
    const english = /:root:not\(:lang\(ar\)\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(english).toContain('--body-size: 1rem;');
    expect(english).toContain('--body-leading: 1.5rem;');
    expect(english).toContain('--caption-size: 0.875rem;');
    expect(english).toContain('--micro-size: 0.75rem;');
    expect(english).toContain('--verse-size: 1.125rem;');
    expect(css).toContain('--body-size: 1.125rem;');
    expect(css).toContain('--body-leading: 1.875rem;');
    expect(css).toContain('--text-body: var(--body-size);');
  });

  it('paints the browser chrome in the page surface colors', () => {
    expect(css).toContain(`--surface: ${SITE_THEME_COLOR_HEX};`);
    expect(css).toContain(`--surface: ${SITE_THEME_COLOR_DARK_HEX};`);
  });

  it('keeps test files out of the class scan', () => {
    expect(css).toContain("@source not '../**/*.test.{ts,tsx}';");
  });

  it('declares only the breakpoints that a class or a media query uses', () => {
    expect(css).not.toMatch(/--breakpoint-(2xl|3xl|4xl):/);
  });

  it('has one way to hide a scrollbar, the scrollbar-none utility', () => {
    expect(css).not.toContain('search-results-scroll');
  });

  it('puts the island wrapper rule in the base layer so a utility can override it', () => {
    expect(css).not.toMatch(/\n\}\n\nastro-island \{/);
    expect(css).toMatch(/@layer base \{\s*astro-island \{\s*display: contents;/);
  });

  it('sizes the error code fluidly so three digits fit a 280 px screen', () => {
    expect(css).toMatch(/--text-error-code:\s*clamp\(/);
  });

  it('wraps long words and addresses in prose', () => {
    const block = css.slice(
      css.indexOf('@utility prose-body'),
      css.indexOf('@utility sponsor-beam')
    );
    expect(block).toMatch(/:is\(p, li\)\s*\{[^}]*wrap-anywhere/);
    expect(block).toMatch(/& a\s*\{[^}]*wrap-anywhere/);
  });
});
