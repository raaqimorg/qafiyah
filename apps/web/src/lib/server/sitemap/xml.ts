function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

type SitemapAlternate = { readonly hreflang: string; readonly href: string };

export type SitemapEntry = {
  readonly loc: string;
  readonly imageLoc?: string | undefined;
  readonly alternates?: readonly SitemapAlternate[] | undefined;
};

const IMAGE_NAMESPACE = ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"';
const XHTML_NAMESPACE = ' xmlns:xhtml="http://www.w3.org/1999/xhtml"';

function alternateXml(alternate: SitemapAlternate): string {
  return `<xhtml:link rel="alternate" hreflang="${escapeXml(alternate.hreflang)}" href="${escapeXml(alternate.href)}"/>`;
}

function entryXml(entry: SitemapEntry): string {
  const image =
    entry.imageLoc === undefined
      ? ''
      : `<image:image><image:loc>${escapeXml(entry.imageLoc)}</image:loc></image:image>`;
  const alternates = (entry.alternates ?? []).map((alternate) => alternateXml(alternate)).join('');
  return `<url><loc>${escapeXml(entry.loc)}</loc>${alternates}${image}</url>`;
}

export function urlsetXml(entries: readonly (string | SitemapEntry)[]): string {
  const normalized = entries.map((entry) => (typeof entry === 'string' ? { loc: entry } : entry));
  const imageNamespace = normalized.some((entry) => entry.imageLoc !== undefined)
    ? IMAGE_NAMESPACE
    : '';
  const xhtmlNamespace = normalized.some((entry) => (entry.alternates ?? []).length > 0)
    ? XHTML_NAMESPACE
    : '';
  const namespace = `${imageNamespace}${xhtmlNamespace}`;
  const body = normalized.map((entry) => entryXml(entry)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${namespace}>${body}</urlset>`;
}

export function sitemapIndexXml(baseUrl: string, sitemapPaths: readonly string[]): string {
  const body = sitemapPaths
    .map((path) => `<sitemap><loc>${escapeXml(`${baseUrl}${path}`)}</loc></sitemap>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>`;
}
