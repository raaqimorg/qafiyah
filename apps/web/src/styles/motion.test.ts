import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

const sourceFiles = (): string[] =>
  (readdirSync(SRC, { recursive: true }) as string[]).filter(
    (file) => /\.(tsx?|astro)$/.test(file) && !/\.test\.tsx?$/.test(file)
  );

describe('motion', () => {
  it('defines the fast, base, and slow durations as theme tokens', () => {
    const css = readFileSync(join(SRC, 'styles/globals.css'), 'utf8');
    expect(css).toContain('--transition-duration-fast: 150ms;');
    expect(css).toContain('--transition-duration-base: 250ms;');
    expect(css).toContain('--transition-duration-slow: 500ms;');
  });

  it('takes every transition duration from the motion tokens', () => {
    const offenders = sourceFiles().flatMap((file) =>
      [...readFileSync(join(SRC, file), 'utf8').matchAll(/\bduration-(?!0\b)\d+|duration-\[/g)].map(
        (match) => `${file}: ${match[0]}`
      )
    );
    expect(offenders).toEqual([]);
  });

  it('stops every spinner and pulse for people who ask for reduced motion', () => {
    const offenders = sourceFiles().flatMap((file) =>
      [
        ...readFileSync(join(SRC, file), 'utf8').matchAll(
          /(?<!motion-safe:)\banimate-(?:spin|pulse)\b/g
        ),
      ].map((match) => `${file}: ${match[0]}`)
    );
    expect(offenders).toEqual([]);
  });
});
