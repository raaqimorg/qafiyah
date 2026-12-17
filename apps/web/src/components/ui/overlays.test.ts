import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');

describe('popover', () => {
  it.each([['./popover.tsx', 'popover']])(
    '%s keeps 8px from the screen edge and scrolls inside the space it has',
    (file, radix) => {
      const source = read(file);
      expect(source).toContain('collisionPadding = 8');
      expect(source).toContain(`max-h-(--radix-${radix}-content-available-height)`);
      expect(source).toContain("arrow ? 'flex flex-col' : 'overflow-y-auto'");
    }
  );

  it.each(['./popover.tsx'])(
    '%s scrolls inside an inner box when it has an arrow, so the arrow outside the edge still shows',
    (file) => {
      expect(read(file)).toContain('<div className="min-h-0 overflow-y-auto">{children}</div>');
    }
  );
});

describe('command input', () => {
  it('is as tall as a control, so the whole field takes a tap', () => {
    const input = /<CommandPrimitive\.Input[\s\S]*?\/>/.exec(read('./command.tsx'))?.[0] ?? '';
    expect(input).toContain('min-h-control-md');
  });
});
