import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { NEW_TAB_LINK, NEW_TAB_NOTE_ID, NewTabIcon } from './new-tab';

const SRC = join(import.meta.dirname, '../..');
const WEB = join(SRC, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path);
    return /\.(tsx|astro|md)$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : [];
  });
}

describe('new tab links', () => {
  it('opens in a new tab without the opener and points at the shared note', () => {
    expect(NEW_TAB_LINK).toEqual({
      target: '_blank',
      rel: 'noopener noreferrer',
      'aria-describedby': NEW_TAB_NOTE_ID,
    });
  });

  it('keeps the arrow on the line of the last word', () => {
    const html = renderToStaticMarkup(<NewTabIcon />);
    expect(html).toMatch(/^<span class="whitespace-nowrap">\u2060<svg/);
  });

  it('draws an arrow that screen readers skip and that points up and toward the end of the line', () => {
    const svg = renderToStaticMarkup(<NewTabIcon />);
    expect(svg).toContain('aria-hidden="true"');
    expect(/<svg[^>]*class="([^"]*)"/.exec(svg)?.[1]?.split(' ')).toContain('rtl:-scale-x-100');
  });

  it('is the only way a link in the app opens a new tab', () => {
    const offenders = sourceFiles(SRC)
      .filter(
        (file) => !file.endsWith('new-tab.tsx') && readFileSync(file, 'utf8').includes('_blank')
      )
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });

  it('marks the outside links of the markdown pages the same way', () => {
    const config = readFileSync(join(WEB, 'astro.config.mjs'), 'utf8');
    expect(config).toContain('processor: unified({');
    expect(config).toContain('rehypeExternalLinks');
    expect(config).toContain(`ariaDescribedBy: '${NEW_TAB_NOTE_ID}'`);
  });

  it('writes the note once in the layout, hidden, in the page language', () => {
    const layout = readFileSync(join(SRC, 'layouts/layout.astro'), 'utf8');
    expect(
      layout.match(/<span id=\{NEW_TAB_NOTE_ID\} hidden>\s*\{chrome\.opensInNewTab\}\s*<\/span>/g)
    ).toHaveLength(2);
  });
});
