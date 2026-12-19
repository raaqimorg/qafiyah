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
      /<div class="([^"]*)">\s*<SearchWithProviders/.exec(source)?.[1]?.split(' ') ?? [];
    expect(wrapper).toContain('self-stretch');
    expect(wrapper).not.toContain('min-h-svh');
  });

  it('keeps the idle spacer short enough for the idle home to fit a 667 px phone screen', () => {
    const css = readFileSync(join(import.meta.dirname, '../styles/globals.css'), 'utf8');
    expect(css).toContain('--spacing-home-idle: 18svh;');
  });

  it('server-renders the search island and hydrates it, so the home title is painted once', () => {
    expect(source).toMatch(/<SearchWithProviders\s+client:load/);
    expect(source).not.toContain('client:only');
    expect(source).not.toContain('search-shell');
  });

  it('renders a search link with its query on the server, so the results layout paints at once', () => {
    expect(source).toContain('serverSearch={serverSearchOf(Astro.url)}');
  });
});
