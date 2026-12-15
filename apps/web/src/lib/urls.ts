import { API_URL, SITE_URL } from '@/lib/constants/config';
import { canonicalPoetFilters } from '@/lib/poet-filters';
import {
  API_V1_PREFIX,
  CDN_URL,
  FACEBOOK_SHARE_URL,
  TELEGRAM_SHARE_URL,
  WHATSAPP_SHARE_URL,
  X_INTENT_TWEET_URL,
} from '@qafiyah/config';

export const TAXONOMY_SECTIONS = ['meters', 'rhymes', 'themes', 'collections'] as const;

export type TaxonomySection = (typeof TAXONOMY_SECTIONS)[number];

export function isTaxonomySection(value: string | undefined): value is TaxonomySection {
  return TAXONOMY_SECTIONS.some((section) => section === value);
}

export function xProfileUrl(): string {
  return `${API_URL}${API_V1_PREFIX}/go/x`;
}

export function telegramUrl(): string {
  return `${API_URL}${API_V1_PREFIX}/go/telegram`;
}

export function githubUrl(): string {
  return `${API_URL}${API_V1_PREFIX}/go/github`;
}

const SHARE_NETWORK_VALUES = ['x', 'whatsapp', 'facebook', 'telegram'] as const;

export type ShareNetwork = (typeof SHARE_NETWORK_VALUES)[number];

export type SharePayload = {
  readonly body: string;
  readonly url: string;
};

export function shareIntent(network: ShareNetwork, payload: SharePayload): string {
  const { body, url } = payload;
  const text = `${body}\n${url}`;
  switch (network) {
    case 'x':
      return `${X_INTENT_TWEET_URL}?text=${encodeURIComponent(text)}`;
    case 'whatsapp':
      return `${WHATSAPP_SHARE_URL}?text=${encodeURIComponent(text)}`;
    case 'telegram':
      return `${TELEGRAM_SHARE_URL}?url=${encodeURIComponent(url)}&text=${encodeURIComponent(body)}`;
    case 'facebook':
      return `${FACEBOOK_SHARE_URL}?u=${encodeURIComponent(url)}`;
  }
}

export function isCanonical(url: URL, canonical: string): boolean {
  return `${url.pathname}${url.search}` === canonical;
}

export function retryUrl(originPathname: string, url: URL): string {
  return `${originPathname}${url.search}`;
}

function encodedPath(path: string): string {
  return new URL(path, SITE_URL).pathname;
}

function withCursor(path: string, cursor?: string): string {
  return cursor === undefined || cursor === ''
    ? path
    : `${path}?${new URLSearchParams({ cursor }).toString()}`;
}

export function taxonomyIndexUrl(section: TaxonomySection): string {
  return `/${section}`;
}

export function taxonomyUrl(section: TaxonomySection, slug: string, cursor?: string): string {
  return withCursor(encodedPath(`/${section}/${slug}`), cursor);
}

export function feelingUrl(slug?: string, cursor?: string): string {
  return slug === undefined ? '/feelings' : withCursor(encodedPath(`/feelings/${slug}`), cursor);
}

export function searchUrl(q: string): string {
  return `/?${new URLSearchParams({ q }).toString()}`;
}

export function wordEndingUrl(slug?: string, cursor?: string): string {
  return slug === undefined ? '/words' : withCursor(encodedPath(`/words/${slug}`), cursor);
}

export function poetsUrl(opts?: {
  cursor?: string | undefined;
  era?: string | undefined;
  q?: string | undefined;
}): string {
  const params = new URLSearchParams();
  if (opts?.era !== undefined && opts.era !== '') params.set('era', opts.era);
  if (opts?.q !== undefined && opts.q !== '') params.set('q', opts.q);
  if (opts?.cursor !== undefined && opts.cursor !== '') params.set('cursor', opts.cursor);
  const query = params.toString();
  return query ? `/poets?${query}` : '/poets';
}

export type PoetUrlOptions = {
  readonly cursor?: string | undefined;
  readonly meter?: readonly string[] | undefined;
  readonly rhyme?: readonly string[] | undefined;
  readonly theme?: readonly string[] | undefined;
};

export function poetUrl(slug: string, opts?: PoetUrlOptions): string {
  const params = new URLSearchParams();
  const filters = canonicalPoetFilters({
    meter: opts?.meter ?? [],
    rhyme: opts?.rhyme ?? [],
    theme: opts?.theme ?? [],
  });
  for (const key of ['meter', 'rhyme', 'theme'] as const) {
    for (const value of filters[key]) params.append(key, value);
  }
  if (opts?.cursor !== undefined && opts.cursor !== '') params.set('cursor', opts.cursor);
  const query = params.toString();
  const path = encodedPath(`/poets/${slug}`);
  return query === '' ? path : `${path}?${query}`;
}

export function poetAvatarUrl(slug: string): string {
  return `${CDN_URL}/poets/${slug}/avatar.webp`;
}

export function poemUrl(slug: string, highlights?: readonly string[]): string {
  const base = `/poems/${slug}`;
  const terms = highlights?.map((term) => term.trim()).filter(Boolean) ?? [];
  if (terms.length === 0) return base;
  return `${base}#h=${terms.map((term) => encodeURIComponent(term)).join(',')}`;
}
