import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PAGE_SPACE } from '@/lib/constants/design-tokens';

const SRC = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(SRC, file), 'utf8');

describe('page spacing', () => {
  it('names the space above and below a page once for browsing pages and once for interface pages', () => {
    expect(PAGE_SPACE).toEqual({ browse: 'my-14 xs:my-20 lg:my-28', page: 'py-16' });
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(
      (file) =>
        /\.(tsx?|astro)$/.test(file) &&
        !file.includes('.test.') &&
        !file.endsWith('design-tokens.ts')
    );
    expect(files.filter((file) => read(file).includes('my-14 xs:my-20 lg:my-28'))).toEqual([]);
    for (const file of [
      'pages/account/index.astro',
      'components/feelings/feeling-page-frame.astro',
    ]) {
      expect(read(file)).toContain('PAGE_SPACE.page');
    }
  });

  it('lets the parent gap own the space between siblings', () => {
    const banned: [string, string[]][] = [
      ['components/previous-next.tsx', ['className="mt-8"']],
      ['pages/poets/index.astro', ['contentGap=']],
      ['pages/feelings/[slug].astro', ['gap-4 pt-8']],
      ['pages/login.astro', ["'mb-2'"]],
      ['components/ui-extended/state-message.tsx', ["className: 'mt-2'"]],
      ['components/search/search-container.tsx', ['"flex flex-col gap-10"', 'gap-3 py-1']],
      ['components/search/filters.tsx', ["'mb-4 md:mb-6'"]],
      [
        'components/search/sections.tsx',
        ['space-y-3', 'text-micro text-text-muted focus:outline-none'],
      ],
      ['components/feelings/feeling-verse-card.tsx', ['py-5']],
      ['pages/500.astro', ['gap-5']],
      ['pages/poets/[slug].astro', ['flex-col gap-3']],
      [
        'components/list-page-body.astro',
        ['items-center justify-center', 'items-start justify-start'],
      ],
    ];
    const offenders = banned.flatMap(([file, needles]) =>
      needles.filter((needle) => read(file).includes(needle)).map((needle) => `${file}: ${needle}`)
    );
    expect(offenders).toEqual([]);
  });

  it('renders the poem source note only when the poem is a variant or has an Arabic variant source', () => {
    expect(read('pages/poems/[slug].astro')).toMatch(
      /\{\(poem\.variantOf \|\| \(poem\.variantSource && locale === DEFAULT_LOCALE\)\) && \(/
    );
  });

  it('spaces markdown sections like the other prose pages', () => {
    expect(read('styles/globals.css')).toMatch(/& h2 \{\s*@apply [^;]*\bmt-8\b/);
  });
});

describe('poem spacing', () => {
  it('scales the gap between the halves of a verse with the poem spacing', () => {
    const css = read('styles/globals.css');
    expect(css).toContain('--spacing-halves-gap: calc(1rem * var(--poem-spacing));');
    expect(css).toContain('--spacing-halves-gap-wide: calc(1.25rem * var(--poem-spacing));');
    expect(css).not.toContain('--poem-halves-spacing');
  });
});

describe('link text on the developers and login pages', () => {
  it('sets the developers link row in the caption step of the type scale', () => {
    for (const page of [
      'components/prose/developers/ar.astro',
      'components/prose/developers/en.astro',
    ])
      expect(read(page)).toContain('class="flex flex-wrap items-center gap-4 text-caption"');
  });

  it('sets the login back link in the caption step of the type scale', () => {
    expect(read('pages/login.astro')).toMatch(
      /textLinkVariants\(\{ variant: 'nav' \}\), 'mx-auto text-caption'/
    );
  });

  it('turns on the wide feelings tree only where its smallest label renders at 14 px or more', () => {
    const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8');
    const rem = Number(/--container-feeling-wide: ([\d.]+)rem;/.exec(css)?.[1]);
    expect((21 * rem * 16) / 980).toBeGreaterThanOrEqual(14);
  });
});
