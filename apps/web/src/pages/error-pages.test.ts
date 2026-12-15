import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import NotFoundPage from './404.astro';
import ServerErrorPage from './500.astro';

async function render(page: typeof NotFoundPage): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(page, {
    request: new Request('https://qafiyah.com/missing'),
    locals: {},
  });
}

const actions = (html: string): string[] => {
  const main = html.slice(html.indexOf('<main'));
  const body = main.slice(0, main.indexOf('</main>'));
  return [...body.matchAll(/<a [^>]*class="([^"]*)"/g)]
    .map((match) => match[1] ?? '')
    .filter((classes) => classes.includes('justify-center'));
};

describe.each([
  ['404', NotFoundPage],
  ['500', ServerErrorPage],
] as const)('the %s page', (_, page) => {
  it('draws both actions as 44 px buttons', async () => {
    const links = actions(await render(page));
    expect(links).toHaveLength(2);
    for (const classes of links) expect(classes).toContain('h-control-md');
  });

  it('puts the message in the heading and the code in a paragraph', async () => {
    const html = await render(page);
    const heading = html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1] ?? '';
    expect(heading).not.toMatch(/^[0-9٠-٩]+$/);
    expect(heading.length).toBeGreaterThan(3);
    expect(html).toMatch(/<p[^>]*text-error-code[^>]*>[0-9٠-٩]+<\/p>/);
  });

  it('lets an action wrap to two lines instead of widening the page', async () => {
    const links = actions(await render(page));
    for (const classes of links) {
      expect(classes).toContain('whitespace-normal');
      expect(classes).toContain('min-h-control-md');
    }
  });

  it('lets the code and message break inside a word, so they never leave a 320 px screen at 200% text', async () => {
    const html = await render(page);
    expect(html).toMatch(/<p[^>]*text-error-code[^>]*wrap-anywhere/);
    expect(html).toMatch(/<h1[^>]*wrap-anywhere/);
  });

  it('sets the code and message with type tokens', async () => {
    const html = await render(page);
    expect(html).not.toContain('text-9xl');
    expect(html).not.toContain('text-4xl');
  });
});

describe('error pages', () => {
  it('share one error page shell, so the code and message never drift apart', async () => {
    const { readFileSync } = await import('node:fs');
    for (const name of ['404', '500']) {
      const source = readFileSync(new URL(`./${name}.astro`, import.meta.url), 'utf8');
      expect(source).toContain('<ErrorPage');
      expect(source).not.toContain('text-error-code');
    }
  });

  it('leaves link colors to the link variants, with no color class beside them', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['./500.astro', './login.astro', '../components/breadcrumbs.astro']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).not.toMatch(/'text-text-muted'\s*\)/);
      expect(source).not.toContain('hover:text-text-muted');
      expect(source).not.toContain("'mx-auto text-text-muted hover:text-text'");
    }
  });

  it('lets the sign-in provider buttons grow and wrap their label at large text', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./login.astro', import.meta.url), 'utf8');
    const line = source.slice(source.indexOf('const PROVIDER_CLASS'), source.indexOf('---', 10));
    for (const cls of ['h-auto', 'min-h-control-lg', 'whitespace-normal', 'py-2', 'text-center']) {
      expect(line.split(/[\s']/)).toContain(cls);
    }
  });

  it('keeps the breadcrumb list free of a repeated direction and a repeated icon color', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(
      new URL('../components/breadcrumbs.astro', import.meta.url),
      'utf8'
    );
    expect(source).not.toContain('dir={');
    expect(source).not.toContain('className="text-text-subtle');
  });
});
