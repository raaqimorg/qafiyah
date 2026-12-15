import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import * as tokens from './design-tokens';
import {
  HEADING,
  HOME_SPACER,
  LIST_ROW,
  LOGO_LINK,
  PAGE_SPACE,
  PROSE,
  SEARCH_TOOLS,
} from './design-tokens';

const SOURCE_ROOT = new URL('../..', import.meta.url).pathname;
const sourceFiles = () =>
  (readdirSync(SOURCE_ROOT, { recursive: true }) as string[]).filter(
    (file) => /\.(astro|tsx|ts)$/.test(file) && !file.includes('.test.')
  );

describe('HEADING', () => {
  it('names one recipe for each heading role', () => {
    expect(HEADING).toEqual({
      page: 'text-title text-text',
      section: 'text-subheading text-text',
      group: 'text-heading text-text',
      panel: 'text-caption text-text',
      label: 'text-caption text-text-muted',
    });
  });

  it('styles every visible heading from a HEADING recipe, except the poem title and the error page message', () => {
    const hand =
      /<h[1-6]\b[^>]*class(?:Name)?=["'`][^"'`]*\btext-(?:display|title|subheading|heading|interface-heading|body|caption|micro)\b/;
    const offenders = sourceFiles().filter(
      (file) =>
        file !== 'components/error-page.astro' &&
        readFileSync(join(SOURCE_ROOT, file), 'utf8')
          .split('\n')
          .some((line) => hand.test(line) && !line.includes('sr-only'))
    );
    expect(offenders).toEqual([]);
  });

  it('replaces TYPE, which only renamed the utilities', () => {
    expect(tokens).not.toHaveProperty('TYPE');
    const offenders = sourceFiles().filter((file) =>
      /\bTYPE\.[a-z]/.test(readFileSync(join(SOURCE_ROOT, file), 'utf8'))
    );
    expect(offenders).toEqual([]);
  });
});

describe('LIST_ROW', () => {
  it('draws a plain divided row for key and limit lists', () => {
    expect(LIST_ROW).toBe('flex items-center justify-between gap-4 border-b border-border py-3');
  });

  it('is the only way those lists build a row', () => {
    const offenders = sourceFiles().filter(
      (file) =>
        readFileSync(join(SOURCE_ROOT, file), 'utf8').includes(
          'justify-between gap-4 border-b border-border py-3'
        ) && !file.endsWith('design-tokens.ts')
    );
    expect(offenders).toEqual([]);
  });
});

describe('HOME_SPACER', () => {
  it('keeps the home search a quarter of the screen down until results show', () => {
    expect(HOME_SPACER.idle).toBe('h-home-idle');
    expect(HOME_SPACER.results).toBe('h-home-results');
  });
});

describe('PROSE', () => {
  it('names one caption under a section heading and one list recipe for prose', () => {
    expect(PROSE.caption).toBe('text-caption text-text-muted');
    expect(PROSE.list).toBe('flex flex-col gap-2 ps-6');
    const prose = sourceFiles().filter((file) => file.startsWith('components/prose/'));
    const offenders = prose.filter((file) => {
      const body = readFileSync(join(SOURCE_ROOT, file), 'utf8');
      return (
        /class="[^"]*\btext-caption text-text-muted\b/.test(body) ||
        /\bflex-col gap-2 ps-6\b/.test(body)
      );
    });
    expect(offenders).toEqual([]);
  });

  it('leaves headings to HEADING', () => {
    expect(PROSE).not.toHaveProperty('title');
    expect(PROSE).not.toHaveProperty('heading');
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

  it('breaks a long address inside a paragraph instead of leaving the screen', () => {
    expect(PROSE.paragraph.split(' ')).toContain('wrap-anywhere');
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
    expect(SEARCH_TOOLS.group.split(' ')).toContain('gap-3');
    expect(SEARCH_TOOLS.group).not.toContain('gap-x-3');
  });

  it('lets each tool button grow taller and wrap its label, so one button fits a 320 px screen at 200% text', () => {
    const classes = SEARCH_TOOLS.button.split(' ');
    expect(classes).toEqual(
      expect.arrayContaining(['h-auto', 'min-h-control-lg', 'max-w-full', 'whitespace-normal'])
    );
    expect(SEARCH_TOOLS.group.split(' ')).toContain('max-w-full');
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
      expect(body).toMatch(/<h1 class=\{HEADING\.page\}>/);
    }
  });
});

describe('PAGE_SPACE', () => {
  it('writes the prose page padding once, so PROSE.page builds from PAGE_SPACE.page', () => {
    expect(PROSE.page.split(' ')).toContain(PAGE_SPACE.page);
    const source = readFileSync(join(import.meta.dirname, 'design-tokens.ts'), 'utf8');
    expect(source.split(PAGE_SPACE.page)).toHaveLength(2);
  });
});
