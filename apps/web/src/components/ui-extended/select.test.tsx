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
        placeholderNoun="meters"
      />
    </MessagesProvider>
  );
}

const triggerOf = (html: string): string =>
  /<button[^>]*aria-haspopup="dialog"[^>]*>/.exec(html)?.[0] ?? '';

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
  it('builds the list from the shadcn Popover and Command', () => {
    expect(source).toContain("from '@/components/ui/popover'");
    expect(source).toContain("from '@/components/ui/command'");
    expect(source).not.toContain('aria-activedescendant');
  });

  it('closes on Tab, which applies the choice, as the select before this branch did', () => {
    expect(source).toMatch(/event\.key === 'Tab'[\s\S]{0,80}close\(\)/);
    expect(source).toMatch(/onKeyDown=\{closeOnTab\(\(\) => setOpen\(false\)\)\}/);
  });

  it('opens from the closed button on ArrowDown and ArrowUp', () => {
    expect(source).toMatch(/'ArrowDown'[\s\S]{0,60}'ArrowUp'[\s\S]{0,120}onOpenChange\(true\)/);
  });

  it('leaves the button to Radix, with one combobox inside the popup, and names the popup and the list', () => {
    const trigger = triggerOf(renderSelect([]));
    expect(trigger).not.toContain('role="combobox"');
    expect(source).not.toContain('aria-controls');
    expect(source).toMatch(/<PopoverContent[^>]*aria-label=\{label\}/s);
    expect(source).toMatch(/<CommandList[^>]*label=\{label\}/s);
    expect(source).not.toMatch(/<CommandList[^>]*aria-label=/s);
  });

  it('does not raise the keyboard when it opens on a touch screen', () => {
    expect(source).toMatch(
      /onOpenAutoFocus=[\s\S]{0,200}pointer: coarse[\s\S]{0,120}preventDefault\(\)/
    );
  });

  it('is at least 12rem wide and fits the space above or below the button', () => {
    expect(source).toContain('w-(--radix-popover-trigger-width) min-w-48');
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
          poemCount={count}
        />
      </MessagesProvider>
    );

  it('hides the check mark from assistive technology', () => {
    expect(render(true)).toMatch(/<div aria-hidden="true"[^>]*><svg/);
    expect(render(false)).not.toContain('<svg');
  });

  it('lets a long label wrap inside its own box, with the count kept whole at the row end', () => {
    const html = render(false, 1200);
    const row = /^<div class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(row).toEqual(expect.arrayContaining(['min-w-0']));
    expect(row).not.toContain('flex-wrap');
    expect(html).toMatch(/<span class="[^"]*flex-1[^"]*wrap-anywhere[^"]*">عنوان طويل جدا<\/span>/);
    expect(html).toMatch(/<span class="[^"]*shrink-0[^"]*">/);
    expect(html).toContain('١٬٢٠٠');
  });
});
