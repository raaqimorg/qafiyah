import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CONTACT_EMAIL,
  COPYRIGHT_EMAIL,
  LEGAL_EMAIL,
  GITHUB_URL,
  PRIVACY_EMAIL,
  RAAQIM_URL,
  TELEGRAM_URL,
  X_PROFILE_URL,
} from '@qafiyah/config';

const ROOT = join(import.meta.dirname, 'pages');
const PAGES = readdirSync(ROOT);
const PROFILE_LINKS = [RAAQIM_URL, GITHUB_URL, X_PROFILE_URL, TELEGRAM_URL];
const EMAILS = [CONTACT_EMAIL, PRIVACY_EMAIL, COPYRIGHT_EMAIL, LEGAL_EMAIL].map(
  (email) => `mailto:${email}`
);
const ROUTES = ['/about', '/privacy', '/terms', '/developers'];
const ROOT_FILES = ['/llms.txt'];

function links(page: string, locale: string): string[] {
  const text = readFileSync(join(ROOT, page, `${locale}.md`), 'utf8');
  const markdown = [...text.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1] ?? '');
  const html = [...text.matchAll(/<a href="([^"]+)"/g)].map((match) => match[1] ?? '');
  return [...markdown, ...html];
}

describe('prose pages', () => {
  it('has an Arabic and an English file for about, privacy and terms', () => {
    expect([...PAGES].sort()).toEqual(['about', 'privacy', 'terms']);
    for (const page of PAGES)
      expect(readdirSync(join(ROOT, page)).sort()).toEqual(['ar.md', 'en.md']);
  });

  it.each(PAGES)('%s links only to known profiles, emails and site pages', (page) => {
    for (const locale of ['ar', 'en']) {
      const prefix = locale === 'en' ? '/en' : '';
      const allowed = [
        ...PROFILE_LINKS,
        ...EMAILS,
        ...ROOT_FILES,
        ...ROUTES.map((route) => `${prefix}${route}`),
      ];
      for (const link of links(page, locale)) expect(allowed).toContain(link);
    }
  });

  it.each(PAGES)('%s links to the same places in both languages', (page) => {
    const english = links(page, 'en').map((link) => link.replace(/^\/en\//, '/'));
    expect(links(page, 'ar').sort()).toEqual(english.sort());
  });

  it.each(PAGES)('%s opens with one top-level heading', (page) => {
    for (const locale of ['ar', 'en']) {
      const text = readFileSync(join(ROOT, page, `${locale}.md`), 'utf8');
      expect(text.startsWith('# ')).toBe(true);
      expect(text.match(/^# /gm)).toHaveLength(1);
    }
  });

  it.each(PAGES)(
    '%s links other sites in plain markdown, which the markdown plugin opens in a new tab',
    (page) => {
      for (const locale of ['ar', 'en']) {
        const text = readFileSync(join(ROOT, page, `${locale}.md`), 'utf8');
        expect(text).not.toMatch(/<a /);
      }
    }
  );
});
