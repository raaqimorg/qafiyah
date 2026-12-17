import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Toolbar } from '@/components/ui/toolbar';
import { POEM_SCALE } from '@/lib/poems/poem-scale';

import { CopyPoemView, PoemToolbar, formatScaleAnnouncement } from './poem-toolbar';

type Props = Parameters<typeof PoemToolbar>[0];

function render(overrides: Partial<Props>) {
  const props: Props = {
    fontScale: POEM_SCALE.font.initial,
    spacingScale: POEM_SCALE.spacing.initial,
    areDiacriticsShown: true,
    copyText: '',
    onFontScaleChange: () => {},
    onSpacingScaleChange: () => {},
    onToggleDiacritics: () => {},
    ...overrides,
  };
  return renderToStaticMarkup(<PoemToolbar {...props} />);
}

function button(html: string, label: string): string {
  return new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`).exec(html)?.[0] ?? '';
}

describe('PoemToolbar', () => {
  it('renders an empty polite status region beside the toolbar for the new size or spacing', () => {
    const html = render({});
    expect(html).toMatch(/<span role="status" class="sr-only"><\/span>/);
  });

  it('words the step result as the setting and its percent, in the page language', () => {
    expect(formatScaleAnnouncement('Text size', 1.2, 'en')).toBe('Text size 120%');
    expect(formatScaleAnnouncement('حجم الخط', 0.8, 'ar')).toBe('حجم الخط ٨٠٪؜');
  });

  it('keeps every button enabled at the default size and spacing', () => {
    const html = render({});
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });

  it('marks a font button unavailable at its limit but keeps it focusable', () => {
    const html = render({ fontScale: POEM_SCALE.font.max });
    const plus = button(html, 'تكبير خط القصيدة');
    expect(plus).toContain('aria-disabled="true"');
    expect(plus).not.toContain('disabled=""');
  });

  it('stops the tighter spacing button at the spacing floor', () => {
    const html = render({ spacingScale: POEM_SCALE.spacing.min });
    expect(button(html, 'تضييق المسافة بين الأبيات')).toContain('aria-disabled="true"');
  });

  it('allows a tighter step while the spacing is above the floor', () => {
    const html = render({ spacingScale: POEM_SCALE.spacing.min + POEM_SCALE.spacing.step });
    expect(button(html, 'تضييق المسافة بين الأبيات')).toContain('aria-disabled="false"');
  });

  it('makes every control a toolbar item, so the arrow keys reach each one', () => {
    const html = render({});
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const tag of buttons) expect(tag).toContain('data-radix-collection-item');
  });

  it('renders one toolbar with two groups: copy and share, then the reading view', () => {
    const html = render({});
    expect(html).toContain('role="toolbar"');
    const groups = html.split('class="flex items-center"').slice(1);
    expect(groups.length).toBe(2);
    expect(groups[1]).toContain('aria-label="إخفاء التشكيل"');
    expect(html).not.toContain('data-toolbar-divider');
  });

  it('keeps its buttons on one row, with no width cap that wraps them on phones', () => {
    const toolbar = /<div role="toolbar"[^>]*>/.exec(render({}))?.[0] ?? '';
    expect(toolbar).not.toContain('grid');
    expect(toolbar).not.toContain('max-w-48');
  });

  it('leaves the color scheme switch to the footer', () => {
    expect(render({})).not.toContain('تبديل المظهر');
  });

  it('marks the diacritics button pressed while diacritics are hidden', () => {
    expect(button(render({ areDiacriticsShown: false }), 'إخفاء التشكيل')).toContain(
      'aria-pressed="true"'
    );
    expect(button(render({ areDiacriticsShown: true }), 'إخفاء التشكيل')).toContain(
      'aria-pressed="false"'
    );
  });

  it('keeps every toolbar button a full 44 px square', () => {
    const buttons = render({}).match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const tag of buttons) {
      expect(tag).toContain('size-control-md');
      expect(tag).not.toContain('min-w-9');
    }
  });
});

describe('PoemToolbar copy status', () => {
  it('floats the failed-copy message on the popover card', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./poem-toolbar.tsx', import.meta.url), 'utf8');
    expect(source).toContain("cardVariants({ variant: 'popover' })");
    expect(source).not.toContain('rounded-md bg-surface-raised px-2 py-1');
  });
});

describe('CopyPoemView', () => {
  const view = (status: 'idle' | 'copied' | 'failed') =>
    renderToStaticMarkup(
      <Toolbar aria-label="t" dir="rtl">
        <CopyPoemView status={status} onCopy={() => {}} />
      </Toolbar>
    );

  it('keeps the button name fixed after a copy and announces through the status region only', () => {
    const html = view('copied');
    expect(button(html, 'نسخ القصيدة')).not.toBe('');
    expect(html).not.toMatch(/<button[^>]*aria-label="تم نسخ القصيدة"/);
    expect(html).toMatch(/<span role="status"[^>]*>[^<]*تم نسخ القصيدة[^<]*<\/span>/);
  });

  it('keeps the failure message inside the toolbar width', () => {
    const popover = /<span role="status"[^>]*>/.exec(view('failed'))?.[0] ?? '';
    expect(popover).not.toContain('whitespace-nowrap');
    expect(popover).not.toContain('start-0');
    expect(popover).toContain('max-w-full');
  });
});
