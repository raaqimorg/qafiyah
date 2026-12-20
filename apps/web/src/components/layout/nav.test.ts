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

  it('links no other language, which lives in the footer', async () => {
    const html = await renderNav('/poems/rHUD', {
      alternates: buildAlternates('/poems/rHUD', ['en']),
    });
    expect(html).not.toContain('hreflang=');
    expect(html).not.toContain('الإنجليزية');
  });

  it('wraps the desktop links onto a second row rather than clipping them', async () => {
    const html = await renderNav('/en');
    expect(html).toMatch(/<ul class="[^"]*md:flex-wrap[^"]*md:justify-end/);
  });

  it('starts the open menu below the header row, wherever the sponsor banner leaves it', async () => {
    const html = await renderNav('/');
    const navSource = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    expect(html).toMatch(/id="qaf-mobile-menu"[^>]*class="[^"]*pt-\(--menu-top\)/);
    expect(html).not.toMatch(/id="qaf-mobile-menu"[^>]*class="[^"]*(pt-30|short:pt-20)/);
    expect(navSource).toMatch(
      /setProperty\(\s*'--menu-top',\s*`\$\{[^`]*header\.getBoundingClientRect\(\)\.bottom/
    );
  });

  it('keeps the sticky header above every raised content layer, such as a verse copy button or the floating share button', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(/<header class="sticky top-0 z-30 /);
  });

  it('wraps the main menu in a header, so every page has a banner landmark', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(/^\s*<header[^>]*>\s*<nav[^>]*aria-label="القائمة الرئيسية"/);
    expect(html).toMatch(/<\/nav>\s*<\/header>/);
  });

  it('moves focus to the main region when a resize to the desktop width closes the open menu', async () => {
    const navSource = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    const handler = navSource.slice(navSource.indexOf("matchMedia('(width >= 48rem)')"));
    expect(handler).toMatch(/header\.contains\(document\.activeElement\)/);
    expect(handler).toMatch(/querySelector<HTMLElement>\('#main'\)\?\.focus\(\)/);
  });

  it('switches from the menu button to the link row at the md width, where every link fits on one row', async () => {
    const html = await renderNav('/en');
    expect(html).toMatch(/<div class="flex items-center gap-3 md:hidden">/);
    expect(html).toMatch(/id="qaf-mobile-menu"[^>]*md:hidden|md:hidden[^>]*id="qaf-mobile-menu"/);
    expect(html).not.toMatch(/\bsm:(hidden|flex)\b/);
    const navSource = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    expect(navSource).toContain("matchMedia('(width >= 48rem)')");
  });

  it('sizes the mobile menu text like a list title, so rows keep room around it', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).toMatch(/<div class="[^"]*text-heading/);
    expect(menu).not.toContain('xxs:text-3xl');
    expect(menu).not.toContain('py-5');
  });

  it('lists the mobile menu links in markup in the order they are drawn, home last', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).not.toContain('flex-col-reverse');
    const hrefs = [...menu.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.at(-1)).toBe('/');
    expect(hrefs[0]).not.toBe('/');
  });

  it('tightens the mobile menu on short screens, so all nine links fit at 320 by 568', async () => {
    const html = await renderNav('/');
    const menu = html.slice(html.indexOf('id="qaf-mobile-menu"'));
    expect(menu).toMatch(/id="qaf-mobile-menu"[^>]*class="[^"]*short:pb-6/);
    expect(menu).toMatch(/<a [^>]*class="[^"]*short:py-2(?!\.)/);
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
    expect(html).toContain('h-10 w-auto md:h-12 xl:h-14');
  });

  it('keeps the mobile menu links in the desktop links in reverse, so home sits at the bottom', async () => {
    const html = await renderNav('/');
    const hrefs = (markup: string) => [...markup.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    const desktopStart = html.indexOf('<ul');
    const desktop = hrefs(html.slice(desktopStart, html.indexOf('id="qaf-mobile-menu"'))).filter(
      (href) => href !== '/account'
    );
    const menu = hrefs(html.slice(html.indexOf('id="qaf-mobile-menu"')));
    const reversed = [...desktop];
    reversed.reverse();
    expect(menu).toEqual(reversed);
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

  it('keeps the mobile menu open while a menu link loads its page, and closes it as the page leaves', () => {
    const source = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    expect(source).not.toMatch(/addEventListener\('click', \(\) => setOpen\(false\)\)/);
    expect(source).toMatch(/addEventListener\('pagehide'[\s\S]*setOpen\(false\)/);
  });

  it('lets a phone menu link break inside a long word', async () => {
    const html = await renderNav('/');
    const link = /<a[^>]*class="([^"]*)"[^>]*>[^<]*<\/a>\s*<\/li>\s*<\/ul>/.exec(
      html.slice(html.indexOf('id="qaf-mobile-menu"'))
    )?.[1];
    expect(link).toContain('wrap-anywhere');
  });
});
