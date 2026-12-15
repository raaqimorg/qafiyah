import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import {
  activeOptionId,
  firstSelectedIndex,
  nextOptionIndex,
  optionId,
  Select,
  SelectListbox,
} from './select';

describe('optionId', () => {
  it('scopes option ids to their listbox, so two selects never share an id', () => {
    expect(optionId('a', 0)).not.toBe(optionId('b', 0));
  });
});

describe('Select', () => {
  it('draws the combobox boundary with the strong border', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <Select label="البحر" options={[]} value={[]} onChange={() => {}} placeholder="الكل" />
      </MessagesProvider>
    );
    expect(html).toMatch(/role="combobox"[^>]*class="[^"]*border-border-strong/);
  });

  it('darkens the trigger while pressed, like every other control', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <Select label="البحر" options={[]} value={[]} onChange={() => {}} placeholder="الكل" />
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

describe('Select option rows at large text', () => {
  it('wraps the checkbox, label, and count inside the row instead of squeezing the label to nothing', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./select.tsx', import.meta.url), 'utf8');
    const row =
      source.split('\n').find((l) => l.includes('<div className="flex min-w-0 flex-1')) ?? '';
    expect(row.split(/[\s"]/)).toContain('flex-wrap');
  });
});

describe('Select at large text', () => {
  it('lets the label wrap beside the clear link and the value shrink beside the chevron', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./select.tsx', import.meta.url), 'utf8');
    expect(source).toContain('flex w-full flex-wrap items-center justify-between gap-x-2');
    expect(source).toContain('block min-w-0 text-caption wrap-anywhere text-text-muted');
    expect(source).toContain("'truncate-ink min-w-0'");
  });
});

describe('Select modes', () => {
  it('has no single select, clear value, disabled, or sort mode', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./select.tsx', import.meta.url), 'utf8');
    for (const unused of ['clearValue', 'sortOptions', 'disabled', 'multiple', 'localeCompare']) {
      expect(source).not.toContain(unused);
    }
  });
});

describe('nextOptionIndex', () => {
  it('moves down and up, wrapping at both ends', () => {
    expect(nextOptionIndex('ArrowDown', 1, 4)).toBe(2);
    expect(nextOptionIndex('ArrowDown', 3, 4)).toBe(0);
    expect(nextOptionIndex('ArrowUp', 0, 4)).toBe(3);
    expect(nextOptionIndex('ArrowUp', 2, 4)).toBe(1);
  });

  it('jumps to the first and last option with Home and End', () => {
    expect(nextOptionIndex('Home', 2, 5)).toBe(0);
    expect(nextOptionIndex('End', 1, 5)).toBe(4);
  });

  it('ignores other keys and an empty list', () => {
    expect(nextOptionIndex('a', 1, 4)).toBeUndefined();
    expect(nextOptionIndex('ArrowDown', 0, 0)).toBeUndefined();
    expect(nextOptionIndex('End', 0, 0)).toBeUndefined();
  });
});

describe('firstSelectedIndex', () => {
  it('starts on the first selected option', () => {
    expect(firstSelectedIndex([false, false, true, true])).toBe(2);
  });

  it('starts on the first option when nothing is selected', () => {
    expect(firstSelectedIndex([false, false])).toBe(0);
    expect(firstSelectedIndex([])).toBe(0);
  });
});

describe('activeOptionId', () => {
  it('names the highlighted option only while it exists', () => {
    expect(activeOptionId('l', 1, 3)).toBe(optionId('l', 1));
    expect(activeOptionId('l', 3, 3)).toBeUndefined();
    expect(activeOptionId('l', 0, 0)).toBeUndefined();
  });
});

describe('SelectListbox', () => {
  const render = () =>
    renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SelectListbox
          id="lb"
          labelledBy="lab"
          showCounts={false}
          highlightedIndex={0}
          options={[{ value: 'a', label: 'أ' }]}
          isSelected={() => true}
          onToggle={() => {}}
          onHighlight={() => {}}
        />
      </MessagesProvider>
    );

  it('names the listbox from the field label', () => {
    expect(render()).toMatch(/role="listbox"[^>]*aria-labelledby="lab"/);
  });

  it('lets a long option label wrap inside the row, with the count kept whole', () => {
    const html = renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SelectListbox
          id="lb"
          labelledBy="lab"
          showCounts
          highlightedIndex={0}
          options={[{ value: 'a', label: 'ط'.repeat(60), poemsCount: 5020 }]}
          isSelected={() => false}
          onToggle={() => {}}
          onHighlight={() => {}}
        />
      </MessagesProvider>
    );
    const row = /<div class="([^"]*min-w-0 flex-1[^"]*)">/.exec(html)?.[1] ?? '';
    expect(row.split(' ')).toEqual(
      expect.arrayContaining(['flex', 'min-w-0', 'flex-1', 'flex-wrap', 'items-center', 'gap-x-2'])
    );
    expect(html).toContain('<span class="min-w-0 wrap-anywhere">');
    expect(html).toMatch(/<span class="[^"]*shrink-0[^"]*">٥٬٠٢٠<\/span>/);
  });

  it('hides the check mark from assistive technology', () => {
    expect(render()).toMatch(/<div aria-hidden="true" class="[^"]*rounded-sm/);
  });
});
