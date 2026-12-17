import { describe, expect, it } from 'vitest';

import { sitemapIndexXml, urlsetXml } from './xml';

describe('urlsetXml', () => {
  it('wraps locs in a urlset', () => {
    const xml = urlsetXml(['https://qafiyah.com/poems/a', 'https://qafiyah.com/poems/b']);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset');
    expect(xml).toContain('<url><loc>https://qafiyah.com/poems/a</loc></url>');
    expect(xml).toContain('<url><loc>https://qafiyah.com/poems/b</loc></url>');
  });

  it('omits the image namespace when no entry carries an image', () => {
    const xml = urlsetXml(['https://qafiyah.com/poems/a', { loc: 'https://qafiyah.com/poems/b' }]);
    expect(xml).not.toContain('xmlns:image');
    expect(xml).not.toContain('<image:image>');
  });

  it('declares the image namespace and nests the avatar when an entry carries one', () => {
    const xml = urlsetXml([
      {
        loc: 'https://qafiyah.com/poets/GuRy',
        imageLoc: 'https://cdn.qafiyah.com/poets/GuRy/avatar.webp',
      },
    ]);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain(
      '<url><loc>https://qafiyah.com/poets/GuRy</loc><image:image><image:loc>https://cdn.qafiyah.com/poets/GuRy/avatar.webp</image:loc></image:image></url>'
    );
  });

  it('leaves avatar-less entries as a bare loc alongside ones that have images', () => {
    const xml = urlsetXml([
      {
        loc: 'https://qafiyah.com/poets/GuRy',
        imageLoc: 'https://cdn.qafiyah.com/poets/GuRy/avatar.webp',
      },
      { loc: 'https://qafiyah.com/poets/tpep' },
    ]);
    expect(xml).toContain('<url><loc>https://qafiyah.com/poets/tpep</loc></url>');
    expect(xml.match(/<image:image>/g)).toHaveLength(1);
  });

  it('escapes an image loc', () => {
    const xml = urlsetXml([
      { loc: 'https://qafiyah.com/p', imageLoc: 'https://cdn.qafiyah.com/a?x=1&y=2' },
    ]);
    expect(xml).toContain('<image:loc>https://cdn.qafiyah.com/a?x=1&amp;y=2</image:loc>');
  });
});

describe('urlsetXml alternates', () => {
  it('keeps the exact output for entries without alternates', () => {
    expect(urlsetXml(['https://qafiyah.com/poems/a'])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://qafiyah.com/poems/a</loc></url></urlset>'
    );
  });

  it('declares the xhtml namespace and lists each alternate', () => {
    const xml = urlsetXml([
      {
        loc: 'https://qafiyah.com/en/poems/a',
        alternates: [
          { hreflang: 'ar', href: 'https://qafiyah.com/poems/a' },
          { hreflang: 'en', href: 'https://qafiyah.com/en/poems/a' },
          { hreflang: 'x-default', href: 'https://qafiyah.com/poems/a' },
        ],
      },
    ]);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain(
      '<url><loc>https://qafiyah.com/en/poems/a</loc><xhtml:link rel="alternate" hreflang="ar" href="https://qafiyah.com/poems/a"/><xhtml:link rel="alternate" hreflang="en" href="https://qafiyah.com/en/poems/a"/><xhtml:link rel="alternate" hreflang="x-default" href="https://qafiyah.com/poems/a"/></url>'
    );
  });
});

describe('sitemapIndexXml', () => {
  it('lists child sitemap URLs under the given base URL', () => {
    const xml = sitemapIndexXml('https://qafiyah.com', [
      '/sitemap/poems/1.xml',
      '/sitemap/poets.xml',
    ]);
    expect(xml).toContain('<sitemapindex');
    expect(xml).toContain('<sitemap><loc>https://qafiyah.com/sitemap/poems/1.xml</loc></sitemap>');
    expect(xml).toContain('<sitemap><loc>https://qafiyah.com/sitemap/poets.xml</loc></sitemap>');
  });
  it('uses whatever base URL it is given (env-aware caller)', () => {
    const xml = sitemapIndexXml('http://localhost:4321', ['/sitemap/poets.xml']);
    expect(xml).toContain('<sitemap><loc>http://localhost:4321/sitemap/poets.xml</loc></sitemap>');
  });
});
