import { describe, expect, it } from 'vitest';

import { localeRoute } from '@/lib/i18n/locales';

const ROUTE_FILES = Object.keys(import.meta.glob(['./**/*.astro', './**/*.ts', '!./**/*.test.ts']));

const NOT_TRANSLATED = new Set([
  '/404',
  '/500',
  '/account/api-keys',
  '/api/consent',
  '/api/me',
  '/api/v1/x',
  '/auth/x',
  '/auth/callback/x',
  '/auth/logout',
  '/healthz',
  '/llms.txt',
  '/robots.txt',
  '/sitemap-index.xml',
  '/sitemap/x/pages.xml',
  '/sitemap/x/poems/x.xml',
  '/sitemap/x/poets.xml',
  '/sitemap/x/words.xml',
  '/sitemap/poems/x.xml',
  '/sitemap/poets.xml',
  '/sitemap/root.xml',
  '/sitemap/taxonomies.xml',
  '/sitemap/words.xml',
  '/.well-known/security.txt',
]);

function routePath(file: string): string {
  const path = file
    .replace(/^\./, '')
    .replace(/\.(astro|ts)$/, '')
    .replaceAll(/\[[^\]]+\]/g, 'x')
    .replace(/\/index$/, '');
  return path === '' ? '/' : path;
}

const ROUTES = ROUTE_FILES.map((file) => routePath(file));
const PAGES = ROUTES.filter((path) => !NOT_TRANSLATED.has(path));

describe('locale routes', () => {
  it('finds the page files', () => {
    expect(PAGES).toContain('/');
    expect(PAGES).toContain('/poems/x');
    expect(PAGES).toContain('/about');
  });

  it('gives every Arabic page an English twin on the same page file', () => {
    const twins = PAGES.map((path) => [path, localeRoute(path === '/' ? '/en' : `/en${path}`)]);
    expect(twins).toEqual(PAGES.map((path) => [path, { locale: 'en', path }]));
  });

  it('gives no English twin to files that are not pages', () => {
    const others = ROUTES.filter((route) => NOT_TRANSLATED.has(route));
    expect(others.map((path) => [path, localeRoute(`/en${path}`)])).toEqual(
      others.map((path) => [path, null])
    );
  });

  it('keeps no page file that serves one language only', () => {
    expect(ROUTE_FILES.filter((file) => file.startsWith('./[locale]/'))).toEqual([]);
  });
});
