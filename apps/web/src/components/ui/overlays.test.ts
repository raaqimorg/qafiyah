import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');

describe('popover and dropdown menu', () => {
  it.each([
    ['./popover.tsx', 'popover'],
    ['./dropdown-menu.tsx', 'dropdown-menu'],
  ])('%s keeps 8px from the screen edge and scrolls inside the space it has', (file, radix) => {
    const source = read(file);
    expect(source).toContain('collisionPadding = 8');
    expect(source).toContain(`max-h-(--radix-${radix}-content-available-height) overflow-y-auto`);
  });
});

describe('command input', () => {
  it('is as tall as a control, so the whole field takes a tap', () => {
    const input = /<CommandPrimitive\.Input[\s\S]*?\/>/.exec(read('./command.tsx'))?.[0] ?? '';
    expect(input).toContain('min-h-control-md');
  });
});
