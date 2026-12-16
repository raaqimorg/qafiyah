import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import type { Locale } from '@qafiyah/config';

const ALLOWED_DIFFERENCES: readonly (readonly [RegExp, string])[] = [
  [/\sdir="ltr"/g, ''],
  [/<\/?bdi>/g, ''],
  [/list-arabic-indic/g, 'list-decimal'],
  [
    /(<span class="text-title text-text wrap-anywhere">[^<]*<\/span>)<span class="text-micro text-text-subtle">[^<]*<\/span>/g,
    '$1',
  ],
];

function skeleton(html: string): string[] {
  let stripped = html;
  for (const [pattern, replacement] of ALLOWED_DIFFERENCES)
    stripped = stripped.replaceAll(pattern, replacement);
  return [...stripped.matchAll(/<(\/?[a-z][a-z0-9-]*)([^>]*)>/g)].map(([, tag, attributes]) => {
    const classes = /\sclass="([^"]*)"/.exec(attributes ?? '')?.[1] ?? '';
    return `${tag} ${classes}`.trim();
  });
}

async function render(modules: Record<string, unknown>, path: string, locale: Locale) {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  const component = (modules[path] as { default: never }).default;
  return await container.renderToString(component, {
    request: new Request('http://localhost/'),
    locals: { locale },
  });
}

const ar = import.meta.glob('./**/ar.astro', { eager: true });
const pairs = Object.keys(ar).map((path) => path.replace('/ar.astro', ''));

describe('prose pairs', () => {
  it('finds the pairs', () => {
    expect(pairs.length).toBeGreaterThan(0);
    const files = readdirSync(import.meta.dirname, { recursive: true }) as string[];
    for (const pair of pairs) {
      expect(files).toContain(join(pair.slice(2), 'en.astro'));
    }
  });

  it.each(pairs)('keeps the tags and classes of %s the same in ar and en', async (pair) => {
    const en = import.meta.glob('./**/en.astro', { eager: true });
    const arHtml = await render(ar, `${pair}/ar.astro`, 'ar');
    const enHtml = await render(en, `${pair}/en.astro`, 'en');
    expect(skeleton(arHtml)).toEqual(skeleton(enHtml));
  });
});
