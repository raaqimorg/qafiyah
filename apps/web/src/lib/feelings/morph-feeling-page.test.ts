import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isFeelingNavigation } from './morph-feeling-page';

const at = (path: string): URL => new URL(path, 'https://qafiyah.com');

describe('isFeelingNavigation', () => {
  it('morphs between the wheel and a feeling page', () => {
    expect(isFeelingNavigation(at('/feelings'), at('/feelings/alhuzn'))).toBe(true);
  });

  it('morphs between two pages of a feeling', () => {
    expect(
      isFeelingNavigation(at('/feelings/alhuzn'), at('/feelings/alhuzn?cursor=eyJhZnRlciI6MzB9'))
    ).toBe(true);
  });

  it('leaves a navigation to another section to the default swap', () => {
    expect(isFeelingNavigation(at('/feelings/alhuzn'), at('/poems/qasida'))).toBe(false);
  });

  it('does not treat a path that only starts with the same letters as a feeling page', () => {
    expect(isFeelingNavigation(at('/feelings'), at('/feelingsx'))).toBe(false);
  });

  it('morphs between two English feeling pages', () => {
    expect(isFeelingNavigation(at('/en/feelings'), at('/en/feelings/alhuzn'))).toBe(true);
  });

  it('leaves a switch between languages to the default swap', () => {
    expect(isFeelingNavigation(at('/feelings/alhuzn'), at('/en/feelings/alhuzn'))).toBe(false);
  });

  it('makes a leaving tree node inert, not aria-hidden, so it never hides a focused element', () => {
    const source = readFileSync(join(import.meta.dirname, 'morph-feeling-page.ts'), 'utf8');
    expect(source).toContain('node.inert = true');
    expect(source).not.toContain("'aria-hidden'");
  });

  it('moves focus to the main region when the focused element leaves with the old page', () => {
    const source = readFileSync(join(import.meta.dirname, 'morph-feeling-page.ts'), 'utf8');
    expect(source).toMatch(/node\.contains\(document\.activeElement\)/);
    expect(source).toMatch(/\.focus\(\{ preventScroll: true \}\)/);
  });

  it('removes a leaving node at the end of its fade only while it still leaves, since the next morph can reuse it', () => {
    const source = readFileSync(join(import.meta.dirname, 'morph-feeling-page.ts'), 'utf8');
    expect(source).toMatch(
      /setTimeout\(\(\) => \{\s*if \(Object\.hasOwn\(node\.dataset, 'leaving'\)\) node\.remove\(\);\s*\}, LEAVE_DURATION_MILLISECONDS\)/
    );
  });

  it('removes the route announcers of earlier visits, which the morph keeps in the body', () => {
    const navigation = readFileSync(
      join(import.meta.dirname, '..', '..', 'components', 'feelings', 'feeling-navigation.astro'),
      'utf8'
    );
    const swap = navigation.slice(navigation.indexOf('event.swap = () => {'));
    expect(swap).toMatch(/querySelectorAll\('\.astro-route-announcer'\)/);
    expect(swap).toMatch(/\.remove\(\)/);
  });
});
