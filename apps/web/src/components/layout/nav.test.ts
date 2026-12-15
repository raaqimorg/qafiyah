import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import { buildAlternates, type Alternate } from '@/lib/i18n/alternates';

import Nav from './nav.astro';

async function renderNav(
  path: string,
  props: { readonly alternates?: readonly Alternate[]; readonly locals?: App.Locals } = {}
): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Nav, {
    request: new Request(`http://localhost${path}`),
    props: { alternates: props.alternates },
    locals: props.locals ?? {},
  });
}

describe('Nav', () => {
  it('marks the page while the phone menu is open and leaves the sponsor banner usable', () => {
    const source = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    expect(source).toContain("document.documentElement.toggleAttribute('data-menu-open', isOpen)");
    expect(source).toContain("!element.matches('[data-sponsor-banner]')");
  });

  it('slides the mobile menu in from the side of its toggle in either direction', async () => {
    const html = await renderNav('/');
    const menu = /<div[^>]*id="qaf-mobile-menu"[^>]*>/.exec(html)?.[0] ?? '';
    expect(menu).toContain('motion-safe:starting:translate-x-full');
    expect(menu).toContain('motion-safe:rtl:starting:-translate-x-full');
  });

  it('marks the current section as the current page in both menus', async () => {
    const html = await renderNav('/poets/oNbs');
    expect(html.match(/href="\/poets"[^>]*aria-current="page"/g)).toHaveLength(2);
    expect(html).not.toMatch(/href="\/"[^>]*aria-current="page"/);
  });

  it('opens and closes the mobile menu with one collapsed toggle button', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(
      /<button[^>]*id="qaf-menu-toggle"[^>]*aria-controls="qaf-mobile-menu"[^>]*aria-expanded="false"/
    );
    expect(html).not.toContain('qaf-menu-close');
  });

  it('starts with the mobile menu hidden inside the main navigation', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(
      /<nav[^>]*aria-label="القائمة الرئيسية"[\s\S]*id="qaf-mobile-menu" hidden/
    );
    expect(html.match(/<nav/g)).toHaveLength(1);
  });

  it('links the same page in English from both menus when a translation exists', async () => {
    const html = await renderNav('/poems/rHUD', {
      alternates: buildAlternates('/poems/rHUD', ['en']),
    });
    expect(html.match(/href="\/en\/poems\/rHUD" hreflang="en"/g)).toHaveLength(2);
    expect(html).toContain('>الإنجليزية</a>');
  });

  it('links the Arabic page from an English page', async () => {
    const html = await renderNav('/poems/rHUD', {
      alternates: buildAlternates('/poems/rHUD', ['en']),
      locals: { locale: 'en' },
    });
    expect(html.match(/href="\/poems\/rHUD" hreflang="ar"/g)).toHaveLength(2);
    expect(html).toContain('>Arabic</a>');
    expect(html).not.toMatch(/[\u0600-\u06FF]<\/a>/);
  });

  it('links no other language when the page has no translation', async () => {
    const html = await renderNav('/poems/rHUD');
    expect(html).not.toContain('hreflang=');
  });

  it('wraps the desktop links onto a second row rather than clipping them', async () => {
    const html = await renderNav('/en');
    expect(html).toMatch(/<ul class="[^"]*sm:flex-wrap[^"]*sm:justify-end/);
  });

  it('sizes the mobile menu rows so every link fits on a phone screen', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).toMatch(/<div class="[^"]*text-large/);
    expect(menu).not.toContain('xxs:text-3xl');
    expect(menu).not.toContain('py-5');
  });

  it('tightens the mobile menu on short screens, so all nine links fit at 320 by 568', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).toMatch(/id="qaf-mobile-menu"[^>]*class="[^"]*short:pt-20[^"]*short:pb-6/);
    expect(menu).toMatch(/<a [^>]*class="[^"]*short:py-1(?!\.)/);
  });

  it('styles the current page link through aria-current, not a second class list', async () => {
    const html = await renderNav('/poets');
    const current = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map((m) => m[0]);
    expect(current).toHaveLength(2);
    for (const tag of current) expect(tag).toContain('aria-[current=page]:decoration-brand');
    expect(html).not.toMatch(/class="[^"]*(?<!:)decoration-brand/);
  });

  it('opens every link in the same tab, since no menu link leaves the site', async () => {
    const html = await renderNav('/');
    expect(html).not.toContain('target=');
    expect(html).not.toContain('noopener');
  });

  it('draws the logo size as one class list', async () => {
    const html = await renderNav('/');
    expect(html).toContain('size-10 md:size-12 xl:size-14');
  });

  it('lists the mobile menu links in the desktop order, so a screen reader reads the same order', async () => {
    const html = await renderNav('/');
    const names = (markup: string) =>
      [...markup.matchAll(/<a [^>]*>\s*([^<]+?)\s*<\/a>/g)].map((m) => m[1]);
    const desktop = html.slice(html.indexOf('<ul'), html.indexOf('id="qaf-mobile-menu"'));
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    const home = names(desktop).filter((name) => name !== 'القائمة الرئيسية');
    expect(names(menu).slice(0, 8)).toEqual(home.slice(0, 8));
  });

  it('draws the mobile menu links bottom to top with CSS, not with the markup order', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).toMatch(/<ul class="[^"]*flex-col-reverse/);
  });

  it('keeps the mobile menu a plain disclosure: a toggle button and an unnamed panel', async () => {
    const html = await renderNav('/');
    const panel = /<div[^>]*id="qaf-mobile-menu"[^>]*>/.exec(html)?.[0] ?? '';
    expect(panel).not.toMatch(/\b(role|aria-label|aria-labelledby|aria-modal)=/);
    expect(html).toMatch(/<button[^>]*id="qaf-menu-toggle"[^>]*aria-label="[^"]+"/);
  });

  it('closes the mobile menu on Escape and returns focus to the toggle', () => {
    const source = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    expect(source).toMatch(/event\.key !== 'Escape'[\s\S]*setOpen\(false\);\s*toggle\.focus\(\)/);
    expect(source).toContain('element.inert = isOpen');
  });

  it('lets a phone menu link break inside a long word', async () => {
    const html = await renderNav('/');
    const link = /<a[^>]*class="([^"]*)"[^>]*>[^<]*<\/a>\s*<\/li>\s*<\/ul>/.exec(
      html.slice(html.indexOf('id="qaf-mobile-menu"'))
    )?.[1];
    expect(link).toContain('wrap-anywhere');
  });
});
