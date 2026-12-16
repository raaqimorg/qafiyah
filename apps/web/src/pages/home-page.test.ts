import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');

describe('home page', () => {
  it('has no text that is hidden from every reader, since the meta description already carries it', () => {
    expect(source).not.toMatch(/aria-hidden="true"[^>]*>\s*\{messages\.homeDescription\}/);
  });

  it('fills the free row of the page grid, so the idle home fits one screen with the banner, nav, and footer', () => {
    const wrapper =
      /<div class="([^"]*)">\s*<div id="search-shell"/.exec(source)?.[1]?.split(' ') ?? [];
    expect(wrapper).toContain('self-stretch');
    expect(wrapper).not.toContain('min-h-svh');
  });

  it('keeps the idle spacer short enough for the idle home to fit a 667 px phone screen', () => {
    const css = readFileSync(join(import.meta.dirname, '../styles/globals.css'), 'utf8');
    expect(css).toContain('--spacing-home-idle: 18svh;');
  });

  it('keeps the static search shell in the page flow, so the footer does not jump when the island hydrates', () => {
    const shell = /<div id="search-shell" class="([^"]*)"/.exec(source)?.[1]?.split(' ') ?? [];
    expect(shell).not.toContain('absolute');
  });

  it('renders the same search shell for every query string, because nginx caches the home page once for all of them', () => {
    expect(source).toContain('<SearchShell messages={messages} />');
    expect(source).not.toContain('searchParams');
  });
});
