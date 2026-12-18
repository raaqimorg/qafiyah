import { SITE_NAME_AR } from '@/lib/seo/site';

import type { Messages } from '@/lib/i18n/messages/types';

const META_DESCRIPTION_MAX_LENGTH = 300;
const EXCERPT_TRAILING_REGEX = /[\s.,;:!?،؛…-]+$/u;

export function sanitizeMetaText(value: string): string {
  return value
    .replaceAll(/["\\]|(?<![A-Za-z])'/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function truncateMetaText(value: string): string {
  return excerptWithEllipsis(value, META_DESCRIPTION_MAX_LENGTH);
}

export function excerptAtWordBoundary(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const cut = value.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
}

export function excerptWithEllipsis(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${excerptAtWordBoundary(value, maxLength - 1).replace(EXCERPT_TRAILING_REGEX, '')}…`;
}

export function withPageNumber(
  lead: string,
  page: number,
  messages: Pick<Messages, 'pageNumber'>
): string {
  return page > 1 ? messages.pageNumber(lead, page) : lead;
}

export function withBrand(lead: string, siteName: string = SITE_NAME_AR): string {
  return `${lead} | ${siteName}`;
}
