import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HOME_SPACER, LOGO_LINK, PROSE, SEARCH_TOOLS, TYPE } from './design-tokens';

describe('TYPE', () => {
  it('maps each named step to its Figma-scale utility class', () => {
    expect(TYPE.display).toBe('text-display');
    expect(TYPE.title).toBe('text-title');
    expect(TYPE.heading).toBe('text-heading');
    expect(TYPE.interfaceHeading).toBe('text-interface-heading');
    expect(TYPE.subheading).toBe('text-subheading');
    expect(TYPE.body).toBe('text-body');
    expect(TYPE.caption).toBe('text-caption');
    expect(TYPE.micro).toBe('text-micro');
  });

  it('does not export the removed bodyLg step', () => {
    expect('bodyLg' in TYPE).toBe(false);
  });
});

describe('HOME_SPACER', () => {
  it('keeps the home search a quarter of the screen down until results show', () => {
    expect(HOME_SPACER.idle).toBe('h-home-idle');
    expect(HOME_SPACER.results).toBe('h-home-results');
  });
});

describe('PROSE', () => {
  it('gives prose titles the list page title size and section headings one step down', () => {
    expect(PROSE.title).toContain('text-title');
    expect(PROSE.heading).toContain('text-subheading');
  });

  it('keeps the sponsorship copy and notes in the prose tokens, so the page has no class file of its own', () => {
    expect(PROSE).not.toHaveProperty('compact');
    for (const lang of ['ar', 'en']) {
      const body = readFileSync(
        join(import.meta.dirname, '../../components/prose/sponsorship', `${lang}.astro`),
        'utf8'
      );
      expect(body).toContain('<p class={PROSE.body}>');
    }
    expect(PROSE.note).toBe('text-micro text-text-subtle');
    expect(
      existsSync(new URL('../../components/prose/sponsorship/classes.ts', import.meta.url))
    ).toBe(false);
  });

  it('caps paragraphs at a readable line length with the prose line height', () => {
    expect(PROSE.paragraph).toContain('max-w-(--container-prose)');
    expect(PROSE.paragraph).toContain('leading-prose');
  });

  it('leaves no hand-set prose line height in the components and pages', () => {
    const root = new URL('../..', import.meta.url).pathname;
    const files = (readdirSync(root, { recursive: true }) as string[]).filter(
      (file) => /\.(astro|tsx)$/.test(file) && !file.includes('.test.')
    );
    const offenders = files.filter((file) =>
      readFileSync(join(root, file), 'utf8').includes('leading-[1.8]')
    );
    expect(offenders).toEqual([]);
  });

  it('leaves no Tailwind default text size in the components and pages', () => {
    const root = new URL('../..', import.meta.url).pathname;
    const files = (readdirSync(root, { recursive: true }) as string[]).filter(
      (file) => /\.(astro|tsx)$/.test(file) && !file.includes('.test.')
    );
    const raw = /(?:^|[\s"'`:])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?=[\s"'`]|$)/m;
    const offenders = files.filter((file) => raw.test(readFileSync(join(root, file), 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe('SEARCH_TOOLS', () => {
  it('lets the search tool row and its button group wrap, so no button leaves a 320 px screen', () => {
    expect(SEARCH_TOOLS.row).toContain('flex-wrap');
    expect(SEARCH_TOOLS.group).toContain('flex-wrap');
  });
});

describe('LOGO_LINK', () => {
  it('dims the logo on hover and more on press, in one place for every logo link', () => {
    expect(LOGO_LINK.split(' ')).toEqual(
      expect.arrayContaining(['hover:opacity-80', 'active:opacity-70', 'focus-ring'])
    );
  });
});

describe('PROSE.page', () => {
  const page = (name: string) =>
    readFileSync(join(import.meta.dirname, '../../pages', `${name}.astro`), 'utf8');

  it('frames every prose page the same way, so each title starts at the same height', () => {
    for (const name of ['developers', 'sponsorship']) {
      expect(page(name)).toContain('PROSE.page');
    }
    const template = readFileSync(
      join(import.meta.dirname, '../../components/prose/prose-page.astro'),
      'utf8'
    );
    expect(template).toContain('PROSE.page');
    expect(template).not.toContain('justify-center');
    for (const name of ['about', 'privacy', 'terms']) {
      expect(page(name)).toContain(`<ProsePage page="${name}"`);
    }
  });

  it('titles the sponsorship page at the prose title size, like its sibling pages', () => {
    for (const lang of ['ar', 'en']) {
      const body = readFileSync(
        join(import.meta.dirname, '../../components/prose/sponsorship', `${lang}.astro`),
        'utf8'
      );
      expect(body).toMatch(/<h1 class=\{PROSE\.title\}>/);
    }
  });
});
