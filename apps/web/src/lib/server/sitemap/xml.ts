function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

type SitemapAlternate = { readonly hreflang: string; readonly href: string };

export type SitemapUrl = {
  readonly loc: string;
  readonly imageLoc?: string | undefined;
  readonly alternates?: readonly SitemapAlternate[] | undefined;
};

const IMAGE_NAMESPACE = ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"';
const XHTML_NAMESPACE = ' xmlns:xhtml="http://www.w3.org/1999/xhtml"';

function alternateXml(alternate: SitemapAlternate): string {
  return `<xhtml:link rel="alternate" hreflang="${escapeXml(alternate.hreflang)}" href="${escapeXml(alternate.href)}"/>`;
}

function urlXml(url: SitemapUrl): string {
  const image =
    url.imageLoc === undefined
      ? ''
      : `<image:image><image:loc>${escapeXml(url.imageLoc)}</image:loc></image:image>`;
  const alternates = (url.alternates ?? []).map((alternate) => alternateXml(alternate)).join('');
  return `<url><loc>${escapeXml(url.loc)}</loc>${alternates}${image}</url>`;
}

export function urlsetXml(urls: readonly (string | SitemapUrl)[]): string {
  const normalized = urls.map((url) => (typeof url === 'string' ? { loc: url } : url));
  const imageNamespace = normalized.some((url) => url.imageLoc !== undefined)
    ? IMAGE_NAMESPACE
    : '';
  const xhtmlNamespace = normalized.some((url) => (url.alternates ?? []).length > 0)
    ? XHTML_NAMESPACE
    : '';
  const namespace = `${imageNamespace}${xhtmlNamespace}`;
  const body = normalized.map((url) => urlXml(url)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${namespace}>${body}</urlset>`;
}

export function sitemapIndexXml(baseUrl: string, sitemapPaths: readonly string[]): string {
  const body = sitemapPaths
    .map((path) => `<sitemap><loc>${escapeXml(`${baseUrl}${path}`)}</loc></sitemap>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>`;
}
