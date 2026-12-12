import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';

export type WordEndingRow = Ok<'/word-endings'>['data'][number];
export type WordEnding = Ok<'/word-endings/{slug}'>['data'];
export type WordEndingWordsPage = Ok<'/word-endings/{slug}/words'>;

export const oneLetterEndings = (): Promise<readonly WordEndingRow[]> =>
  unwrap(() => apiServer.GET('/word-endings'));

export async function wordEndingSlugs(): Promise<readonly string[]> {
  const rows = await unwrap(() => apiServer.GET('/word-endings/slugs'));
  return rows.map((row) => row.slug);
}

export async function wordEnding(slug: string): Promise<WordEnding | null> {
  const result = await safeCall(() =>
    apiServer.GET('/word-endings/{slug}', { params: { path: { slug } } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return result.data.data;
}

export async function wordEndingWords(
  slug: string,
  cursor: string | undefined
): Promise<WordEndingWordsPage | null> {
  const result = await safeCall(() =>
    apiServer.GET('/word-endings/{slug}/words', {
      params: { path: { slug }, query: cursor === undefined ? {} : { cursor } },
    })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  if (cursor !== undefined && result.data.data.length === 0) return null;
  return result.data;
}
