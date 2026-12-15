import { readFileSync } from 'node:fs';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MessagesProvider } from '@/lib/i18n/messages-context';

import { ALL_OPTION_VALUE, Select, SelectOptionContent, toggleOption } from './select';

const source = readFileSync(new URL('./select.tsx', import.meta.url), 'utf8');

const OPTIONS = [
  { value: 'altawil', label: 'الطويل' },
  { value: 'albasit', label: 'البسيط' },
];

function renderSelect(value: readonly string[]): string {
  return renderToStaticMarkup(
    <MessagesProvider locale="ar">
      <Select
        label="البحر"
        options={OPTIONS}
        value={value}
        onChange={() => {}}
        placeholder="الكل"
        placeholderCount="meters"
      />
    </MessagesProvider>
  );
}

const triggerOf = (html: string): string =>
  /<button[^>]*role="combobox"[^>]*>/.exec(html)?.[0] ?? '';

describe('toggleOption', () => {
  it('adds an option that is not chosen and removes one that is', () => {
    expect(toggleOption(['altawil'], 'albasit')).toEqual(['altawil', 'albasit']);
    expect(toggleOption(['altawil', 'albasit'], 'altawil')).toEqual(['albasit']);
  });

  it('clears the choice when the "all" option is picked', () => {
    expect(toggleOption(['altawil'], ALL_OPTION_VALUE)).toEqual([]);
  });
});

describe('Select', () => {
  it('builds the list from the shadcn Popover and Command, with no keyboard code of its own', () => {
    expect(source).toContain("from '@/components/ui/popover'");
    expect(source).toContain("from '@/components/ui/command'");
    expect(source).not.toContain('onKeyDown');
    expect(source).not.toContain('aria-activedescendant');
  });

  it('opens from a closed button that names its field and its value', () => {
    const trigger = triggerOf(renderSelect([]));
    expect(trigger).toContain('type="button"');
    expect(trigger).toContain('aria-expanded="false"');
    const ids = /aria-labelledby="([^"]*)"/.exec(trigger)?.[1]?.split(' ') ?? [];
    expect(ids).toHaveLength(2);
  });

  it('draws the trigger as the boxed input with the strong border, pressed like every control', () => {
    const classes = /class="([^"]*)"/.exec(triggerOf(renderSelect([])))?.[1]?.split(' ') ?? [];
    expect(classes).toEqual(
      expect.arrayContaining(['border-border-strong', 'active:bg-surface-pressed'])
    );
    expect(source).toContain("inputVariants({ variant: 'box', size: 'lg' })");
  });

  it('shows the placeholder, the one chosen label, or the count of chosen options', () => {
    expect(renderSelect([])).toContain('الكل');
    expect(renderSelect(['albasit'])).toContain('البسيط');
    expect(renderSelect(['altawil', 'albasit'])).not.toContain('البسيط');
  });

  it('offers a clear button only when something is chosen', () => {
    expect(renderSelect([])).not.toMatch(/<button[^>]*aria-label="[^"]*البحر"/);
    expect(renderSelect(['altawil'])).toMatch(/<button[^>]*aria-label="[^"]*البحر"/);
  });

  it('lets the label wrap beside the clear link and the value shrink beside the chevron', () => {
    expect(source).toContain('flex w-full flex-wrap items-center justify-between gap-x-2');
    expect(source).toContain('block min-w-0 text-caption wrap-anywhere text-text-muted');
    expect(source).toContain("'truncate-ink min-w-0'");
  });

  it('has no single select, disabled, or sort mode', () => {
    for (const unused of ['sortOptions', 'disabled', 'multiple', 'localeCompare']) {
      expect(source).not.toContain(unused);
    }
  });

  it('marks each option checked or not, since the list highlight is not the choice', () => {
    expect(source).toContain('aria-checked={isChosen}');
  });
});

describe('SelectOptionContent', () => {
  const render = (isChosen: boolean, count?: number) =>
    renderToStaticMarkup(
      <MessagesProvider locale="ar">
        <SelectOptionContent
          label="عنوان طويل جدا"
          isChosen={isChosen}
          showCounts={count !== undefined}
          poemsCount={count}
        />
      </MessagesProvider>
    );

  it('hides the check mark from assistive technology', () => {
    expect(render(true)).toMatch(/<div aria-hidden="true"[^>]*><svg/);
    expect(render(false)).not.toContain('<svg');
  });

  it('lets a long label wrap inside the row, with the count kept whole', () => {
    const html = render(false, 1200);
    const row = /^<div class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(row).toEqual(expect.arrayContaining(['flex-wrap', 'min-w-0']));
    expect(html).toMatch(/<span class="[^"]*wrap-anywhere[^"]*">عنوان طويل جدا<\/span>/);
    expect(html).toContain('١٬٢٠٠');
  });
});
