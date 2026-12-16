import { readFileSync } from 'node:fs';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Toolbar, ToolbarButton, ToolbarGroup } from './toolbar';

function separators(html: string): number {
  return html.match(/data-toolbar-divider/g)?.length ?? 0;
}

describe('Toolbar', () => {
  it('renders a labeled toolbar container', () => {
    const html = renderToStaticMarkup(
      <Toolbar aria-label="Poem" dir="rtl">
        <ToolbarGroup>
          <ToolbarButton>a</ToolbarButton>
        </ToolbarGroup>
      </Toolbar>
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="Poem"');
    expect(html).toContain('aria-orientation="horizontal"');
    expect(html).toContain('dir="rtl"');
    const toolbar = /<div role="toolbar"[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(toolbar).toContain('relative');
    expect(toolbar).not.toContain('bg-surface-raised');
    expect(toolbar).not.toContain('border');
  });

  it('separates groups with space alone, with no divider line', () => {
    const html = renderToStaticMarkup(
      <Toolbar aria-label="Poem" dir="ltr">
        <ToolbarGroup>a</ToolbarGroup>
        <ToolbarGroup>b</ToolbarGroup>
        <ToolbarGroup>c</ToolbarGroup>
      </Toolbar>
    );
    expect(separators(html)).toBe(0);
    expect(html).not.toContain('role="separator"');
    const toolbar = /<div role="toolbar"[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(toolbar).toContain('sm:gap-x-2');
  });

  it('takes its keyboard handling from Radix, not from a hand-built roving tab index', () => {
    const source = readFileSync(new URL('./toolbar.tsx', import.meta.url), 'utf8');
    expect(source).toContain('ToolbarPrimitive.Root');
    expect(source).not.toContain('tabIndex');
    expect(source).not.toContain('onKeyDown');
  });

  it('keeps each group whole when the toolbar wraps, so no button sits alone on a row', () => {
    const html = renderToStaticMarkup(
      <Toolbar aria-label="Poem" dir="rtl">
        <ToolbarGroup>a</ToolbarGroup>
      </Toolbar>
    );
    const group = /<div role="toolbar"[^>]*><div class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(group).toContain('flex');
    expect(group).not.toContain('contents');
  });
});
