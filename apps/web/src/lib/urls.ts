import { SITE_URL } from '@/env';
import { canonicalPoetFilters } from '@/lib/poets/poet-filters';
import {
  CDN_URL,
  FACEBOOK_SHARE_URL,
  TELEGRAM_SHARE_URL,
  WHATSAPP_SHARE_URL,
  X_SHARE_INTENT_URL,
} from '@qafiyah/config';

import type { BrowsableTaxonomy } from '@/lib/browsable-taxonomies';

const SHARE_NETWORK_VALUES = ['x', 'whatsapp', 'facebook', 'telegram'] as const;

export type ShareNetwork = (typeof SHARE_NETWORK_VALUES)[number];

export type SharePayload = {
  readonly text: string;
  readonly url: string;
};

export function shareIntent(network: ShareNetwork, payload: SharePayload): string {
  const { text, url } = payload;
  const textWithUrl = `${text}\n${url}`;
  switch (network) {
    case 'x':
      return `${X_SHARE_INTENT_URL}?text=${encodeURIComponent(textWithUrl)}`;
    case 'whatsapp':
      return `${WHATSAPP_SHARE_URL}?text=${encodeURIComponent(textWithUrl)}`;
    case 'telegram':
      return `${TELEGRAM_SHARE_URL}?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    case 'facebook':
      return `${FACEBOOK_SHARE_URL}?u=${encodeURIComponent(url)}`;
  }
}

export function isPathSegment(value: string): boolean {
  return !/[/\\]/u.test(value);
}

export function isCanonical(url: URL, canonical: string): boolean {
  return `${url.pathname}${url.search}` === canonical;
}

export function retryUrl(originPathname: string, url: URL): string {
  return `/${originPathname.replace(/^[/\\]+/u, '')}${url.search}`;
}

function encodedPath(section: string, slug: string): string {
  const segment = slug.replaceAll(/[/\\?#]/gu, (character) => encodeURIComponent(character));
  return new URL(`/${section}/${segment}`, SITE_URL).pathname;
}

function setPosition(params: URLSearchParams, cursor?: string, page?: number): void {
  if (cursor === undefined || cursor === '') return;
  params.set('cursor', cursor);
  if (page !== undefined && page > 1) params.set('page', String(page));
}

function withCursor(path: string, cursor?: string, page?: number): string {
  const params = new URLSearchParams();
  setPosition(params, cursor, page);
  const search = params.toString();
  return search === '' ? path : `${path}?${search}`;
}

export function taxonomyIndexUrl(taxonomy: BrowsableTaxonomy): string {
  return `/${taxonomy}`;
}

export function taxonomyUrl(
  taxonomy: BrowsableTaxonomy,
  slug: string,
  cursor?: string,
  page?: number
): string {
  return withCursor(encodedPath(taxonomy, slug), cursor, page);
}

export function feelingsUrl(): string {
  return '/feelings';
}

export function feelingUrl(slug: string, cursor?: string, page?: number): string {
  return withCursor(encodedPath('feelings', slug), cursor, page);
}

export function searchUrl(query: string): string {
  return `/?${new URLSearchParams({ q: query }).toString()}`;
}

export function wordEndingsUrl(): string {
  return '/words';
}

export function wordEndingUrl(slug: string, cursor?: string, page?: number): string {
  return withCursor(encodedPath('words', slug), cursor, page);
}

export function poetsUrl(options?: {
  cursor?: string | undefined;
  page?: number | undefined;
  era?: string | undefined;
  query?: string | undefined;
}): string {
  const params = new URLSearchParams();
  if (options?.era !== undefined && options.era !== '') params.set('era', options.era);
  if (options?.query !== undefined && options.query !== '') params.set('q', options.query);
  setPosition(params, options?.cursor, options?.page);
  const search = params.toString();
  return search ? `/poets?${search}` : '/poets';
}

export type PoetUrlOptions = {
  readonly cursor?: string | undefined;
  readonly page?: number | undefined;
  readonly meter?: readonly string[] | undefined;
  readonly rhyme?: readonly string[] | undefined;
  readonly theme?: readonly string[] | undefined;
};

export function poetUrl(slug: string, options?: PoetUrlOptions): string {
  const params = new URLSearchParams();
  const filters = canonicalPoetFilters({
    meter: options?.meter ?? [],
    rhyme: options?.rhyme ?? [],
    theme: options?.theme ?? [],
  });
  for (const key of ['meter', 'rhyme', 'theme'] as const) {
    for (const value of filters[key]) params.append(key, value);
  }
  setPosition(params, options?.cursor, options?.page);
  const query = params.toString();
  const path = encodedPath('poets', slug);
  return query === '' ? path : `${path}?${query}`;
}

export function poetAvatarUrl(slug: string): string {
  return `${CDN_URL}/poets/${slug}/avatar.webp`;
}

export function poemUrl(slug: string, highlights?: readonly string[]): string {
  const base = `/poems/${slug}`;
  const words = highlights?.map((word) => word.trim()).filter(Boolean) ?? [];
  if (words.length === 0) return base;
  return `${base}#h=${words.map((word) => encodeURIComponent(word)).join(',')}`;
}
