import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { nextToolbarIndex, Toolbar, ToolbarGroup } from './toolbar';

function separators(html: string): number {
  return html.match(/data-toolbar-divider/g)?.length ?? 0;
}

describe('Toolbar', () => {
  it('renders a labeled toolbar container', () => {
    const html = renderToStaticMarkup(
      <Toolbar aria-label="Poem">
        <ToolbarGroup>
          <button type="button">a</button>
        </ToolbarGroup>
      </Toolbar>
    );
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="Poem"');
    expect(html).toContain('relative');
    const toolbar = /<div role="toolbar"[^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(toolbar).not.toContain('bg-surface-raised');
    expect(toolbar).not.toContain('border');
  });

  it('draws a divider between groups and none after the last', () => {
    const html = renderToStaticMarkup(
      <Toolbar aria-label="Poem">
        <ToolbarGroup>a</ToolbarGroup>
        <ToolbarGroup>b</ToolbarGroup>
        <ToolbarGroup>c</ToolbarGroup>
      </Toolbar>
    );
    expect(separators(html)).toBe(2);
  });
});

describe('nextToolbarIndex', () => {
  it('moves forward with ArrowLeft in right-to-left text', () => {
    expect(nextToolbarIndex(0, 8, 'ArrowLeft', 'rtl')).toBe(1);
  });

  it('moves forward with ArrowRight in left-to-right text', () => {
    expect(nextToolbarIndex(0, 8, 'ArrowRight', 'ltr')).toBe(1);
  });

  it('moves backward with ArrowRight in right-to-left text', () => {
    expect(nextToolbarIndex(3, 8, 'ArrowRight', 'rtl')).toBe(2);
  });

  it('jumps to the ends with Home and End', () => {
    expect(nextToolbarIndex(4, 8, 'Home', 'ltr')).toBe(0);
    expect(nextToolbarIndex(4, 8, 'End', 'ltr')).toBe(7);
  });

  it('wraps past either end', () => {
    expect(nextToolbarIndex(7, 8, 'ArrowLeft', 'rtl')).toBe(0);
    expect(nextToolbarIndex(0, 8, 'ArrowLeft', 'ltr')).toBe(7);
  });

  it('keeps the current item for any other key', () => {
    expect(nextToolbarIndex(2, 8, 'Enter', 'ltr')).toBe(2);
  });
});
