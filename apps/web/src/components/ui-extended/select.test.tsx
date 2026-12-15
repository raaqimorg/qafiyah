import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { optionId, Select } from './select';

describe('optionId', () => {
  it('scopes option ids to their listbox, so two selects never share an id', () => {
    expect(optionId('a', 0)).not.toBe(optionId('b', 0));
  });
});

describe('Select', () => {
  it('draws the combobox boundary with the strong border', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <Select label="البحر" options={[]} value="" onChange={() => {}} placeholder="الكل" />
      </MessagesProvider>
    );
    expect(html).toMatch(/role="combobox"[^>]*class="[^"]*border-border-strong/);
  });

  it('darkens the trigger while pressed, like every other control', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <Select label="البحر" options={[]} value="" onChange={() => {}} placeholder="الكل" />
      </MessagesProvider>
    );
    expect(html).toMatch(/role="combobox"[^>]*class="[^"]*active:bg-surface-pressed/);
  });
});

describe('Select design tokens', () => {
  it('builds the trigger from the boxed input and the check mark from the icon scale', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./select.tsx', import.meta.url), 'utf8');
    expect(source).toContain("inputVariants({ variant: 'box', size: 'lg' })");
    expect(source).not.toContain('h-control-lg w-full items-center justify-between rounded-md');
    expect(source).toContain('<Icon icon={Check} size="xs"');
  });
});
