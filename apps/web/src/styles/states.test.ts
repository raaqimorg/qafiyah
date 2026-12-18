import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buttonVariants } from '@/components/ui/button';

const SRC = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(SRC, file), 'utf8');
const sourceFiles = (): string[] =>
  (readdirSync(SRC, { recursive: true }) as string[]).filter(
    (file) => /\.(tsx?|astro)$/.test(file) && !/\.test\.tsx?$/.test(file)
  );
const css = read('styles/globals.css');

function luminance(hex: string): number {
  const channel = (index: number): number => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const contrast = (a: string, b: string): number => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
};
const darkToken = (name: string): string => {
  const block = css.slice(css.indexOf('.dark {'));
  return new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(block)?.[1] ?? '';
};

describe('state colors in dark mode', () => {
  it('lets hover, press and the pressed fill show on a raised surface', () => {
    const raised = darkToken('surface-raised');
    expect(contrast(darkToken('surface-hover'), raised)).toBeGreaterThanOrEqual(1.15);
    expect(contrast(darkToken('surface-sunken'), raised)).toBeGreaterThanOrEqual(1.1);
    expect(contrast(darkToken('surface-pressed'), raised)).toBeGreaterThanOrEqual(1.3);
  });
});

describe('pressed and expanded states', () => {
  it('keeps hover and press visible on a pressed subtle button', () => {
    for (const variant of ['subtle'] as const) {
      const classes = buttonVariants({ variant }).split(' ');
      expect(classes).toContain('aria-pressed:hover:bg-surface-hover');
      expect(classes).toContain('aria-pressed:active:bg-surface-pressed');
      expect(classes).toContain('forced-colors:aria-pressed:hover:bg-system-highlight');
      expect(classes).toContain('forced-colors:aria-pressed:active:bg-system-highlight');
    }
  });

  it('marks a pressed or expanded control in forced colors with the system highlight', () => {
    for (const variant of ['subtle', 'toggle'] as const) {
      expect(buttonVariants({ variant })).toContain(
        'forced-colors:aria-pressed:bg-system-highlight'
      );
    }
    expect(buttonVariants({ variant: 'toggle' })).toContain(
      'forced-colors:aria-expanded:bg-system-highlight'
    );
  });

  it('names the forced-colors system colors as tokens, never as arbitrary values', () => {
    expect(css).toContain('--color-system-highlight: Highlight;');
    const offenders = sourceFiles().filter((file) =>
      /-\[(?:Highlight|HighlightText|CanvasText|Canvas|Mark|MarkText)\]/.test(read(file))
    );
    expect(offenders).toEqual([]);
  });
});

describe('disabled state', () => {
  it('draws a disabled control one way: half opacity and no pointer', () => {
    const classes = buttonVariants().split(' ');
    expect(classes).toContain('aria-disabled:pointer-events-none');
    expect(classes).toContain('aria-disabled:opacity-50');
    expect(read('components/poem/poem-toolbar.tsx')).not.toContain('STEP_BUTTON');
    expect(read('components/previous-next.tsx')).toMatch(/DISABLED_CLASS = cn\([\s\S]*?opacity-50/);
  });
});

describe('reduced motion', () => {
  it('moves nothing with a transform, size or blur transition unless motion is allowed', () => {
    const moving =
      /(?<!motion-safe:)\btransition-(?:transform|\[[^\]]*(?:height|top|transform|filter|aspect-ratio)[^\]]*\])/g;
    const offenders = sourceFiles().flatMap((file) =>
      [...read(file).matchAll(moving)].map((match) => `${file}: ${match[0]}`)
    );
    expect(offenders).toEqual([]);
  });

  it('scrolls smoothly only after it checks for reduced motion', () => {
    const offenders = sourceFiles().filter((file) => {
      const body = read(file);
      return body.includes("behavior: 'smooth'") && !body.includes('prefers-reduced-motion');
    });
    expect(offenders).toEqual([]);
  });

  it('stops the sponsor banner examples for people who ask for reduced motion', () => {
    expect(read('pages/sponsorship.astro')).toContain('prefers-reduced-motion');
  });
});

describe('page chrome', () => {
  it('opens the footer menu items with the shared pressed fill', () => {
    expect(read('components/layout/footer-links.tsx')).not.toContain('active:bg-surface-hover');
    expect(read('components/layout/footer-links.tsx')).toContain('active:bg-surface-pressed');
  });

  it('never shrinks the footer text as the screen widens', () => {
    expect(read('components/layout/footer.astro')).not.toContain('sm:text-micro');
  });

  it('separates breadcrumbs with a mirrored chevron icon at a readable size', () => {
    const crumbs = read('components/layout/breadcrumbs.astro');
    expect(crumbs).not.toContain('›');
    expect(crumbs).toContain('rtl:rotate-180');
    expect(crumbs).not.toContain('text-xxs');
  });
});

const lightToken = (name: string): string => {
  const block = css.slice(0, css.indexOf('.dark {'));
  return new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(block)?.[1] ?? '';
};
const TEXT_TOKENS = ['text', 'text-muted', 'text-subtle', 'brand', 'danger'];
const SURFACE_TOKENS = ['surface', 'surface-raised', 'surface-sunken', 'surface-hover'];

describe('text on the surfaces that the code uses', () => {
  for (const [mode, token] of [
    ['light', lightToken],
    ['dark', darkToken],
  ] as const) {
    for (const text of TEXT_TOKENS) {
      for (const surface of SURFACE_TOKENS) {
        it(`reads ${text} on ${surface} in ${mode} at 4.5:1`, () => {
          expect(contrast(token(text), token(surface))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});

describe('control boundaries on the surfaces that the code uses', () => {
  for (const [mode, token] of [
    ['light', lightToken],
    ['dark', darkToken],
  ] as const) {
    for (const surface of SURFACE_TOKENS) {
      it(`draws border-strong on ${surface} in ${mode} at 3:1`, () => {
        expect(contrast(token('border-strong'), token(surface))).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

describe('button text while pressed', () => {
  const variants = [
    'default',
    'destructive-outline',
    'outline',
    'plain',
    'subtle',
    'toggle',
    'chip',
  ] as const;
  const textWhilePressed = (classes: string[]): string => {
    const active = classes.find((name) =>
      /^active:text-(text|text-muted|text-subtle|danger)$/.test(name)
    );
    const rest = classes.find((name) => /^text-(text|text-muted|text-subtle|danger)$/.test(name));
    return (active ?? rest ?? 'text-text').replace(/^(active:)?text-/, '');
  };
  for (const [mode, token] of [
    ['light', lightToken],
    ['dark', darkToken],
  ] as const) {
    for (const variant of variants) {
      const classes = buttonVariants({ variant }).split(' ');
      const fill = classes
        .find((name) => name.startsWith('active:bg-surface-'))
        ?.replace('active:bg-', '');
      if (fill === undefined) continue;
      it(`reads ${variant} at 4.5:1 on its pressed fill in ${mode}`, () => {
        expect(contrast(token(textWhilePressed(classes)), token(fill))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
