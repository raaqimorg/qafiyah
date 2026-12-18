import { Result } from 'effect';

import { MAX_SEARCH_QUERY_LENGTH, POEMS_PER_PAGE, SECONDS_PER_HOUR } from '@qafiyah/config';

import { parseJson, parseJsonObject } from '../lib/json';

import { SEARCH } from './target';

import type { BodyCheck, WireHead } from './types';

export const ar = (s: string) => encodeURIComponent(s);

export type SearchParams = {
  readonly query?: string;
  readonly sections?: readonly string[];
  readonly exact?: string;
  readonly poemsCursor?: string;
  readonly poetsCursor?: string;
  readonly era?: readonly string[];
  readonly meter?: readonly string[];
  readonly rhyme?: readonly string[];
  readonly theme?: readonly string[];
  readonly poemType?: readonly string[];
  readonly collection?: readonly string[];
  readonly poet?: readonly string[];
  readonly extra?: Readonly<Record<string, string>>;
};

export function searchUrl(params: SearchParams): string {
  const parts: string[] = [];
  const scalar = (key: string, value: string | undefined) => {
    if (value !== undefined) parts.push(`${key}=${encodeURIComponent(value)}`);
  };
  const list = (key: string, values: readonly string[] | undefined) => {
    if (!values) return;
    for (const value of values) parts.push(`${key}=${encodeURIComponent(value)}`);
  };
  scalar('query', params.query);
  list('sections', params.sections);
  scalar('exact', params.exact);
  scalar('poemsCursor', params.poemsCursor);
  scalar('poetsCursor', params.poetsCursor);
  list('era', params.era);
  list('meter', params.meter);
  list('rhyme', params.rhyme);
  list('theme', params.theme);
  list('poemType', params.poemType);
  list('collection', params.collection);
  list('poet', params.poet);
  for (const [key, value] of Object.entries(params.extra ?? {})) {
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return `${SEARCH}?${parts.join('&')}`;
}

export const cursorOf = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
export const offsetCursor = (offset: number): string => cursorOf({ offset });

export const rawSearch = (queryString: string): string => `${SEARCH}?${queryString}`;
export const rawSearchWithQuery = (queryString: string): string =>
  `${SEARCH}?query=${ar(QUERY_AR)}&${queryString}`;

export const QUERY_AR = 'حب';
export const POET_QUERY_AR = 'المتنبي';
export const PHRASE_AR = 'ما بين';

export const DIACRITICS_AR = 'ح\u064Fب\u0651';
export const TATWEEL_AR = `حب${'\u0640'.repeat(8)}`;
export const ZWNJ_AR = 'م\u200Cن';
export const BIDI_OVERRIDE = '\u202Eحب\u202C';
export const BOM_PREFIXED = '\uFEFFحب';
export const PRESENTATION_FORM = '\uFEFBحب';
export const NUL_QUERY = '\u0000حب';
export const DIACRITICS_ONLY = '\u064B\u064C\u064D';
export const EMOJI_AT_LIMIT = '\u{1F600}'.repeat(MAX_SEARCH_QUERY_LENGTH);
export const EMOJI_OVER_LIMIT = '\u{1F600}'.repeat(MAX_SEARCH_QUERY_LENGTH + 1);
export const COMBINING_OVERFLOW = `ح${'\u0651'.repeat(MAX_SEARCH_QUERY_LENGTH + 1)}`;

export const expectJsonObject: BodyCheck = (body, res) => {
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('json')) {
    return Result.fail(`200 but content-type is "${contentType}", expected JSON`);
  }
  const decoded = parseJson(body);
  if (Result.isFailure(decoded)) {
    return Result.fail(`200 with JSON content-type but body did not parse (${body.length} bytes)`);
  }
  const parsed = decoded.success;
  if (parsed === null || typeof parsed !== 'object') {
    return Result.fail(
      `200 JSON body is ${parsed === null ? 'null' : typeof parsed}, expected an object`
    );
  }
  if ('error' in parsed) {
    return Result.fail('200 response carries a top-level `error` field');
  }
  return Result.succeed(undefined);
};

export const expectMarkup: BodyCheck = (body, res) => {
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('html')) {
    return Result.fail(`200 but content-type is "${contentType}", expected HTML`);
  }
  if (!body.includes('<')) {
    return Result.fail(`200 HTML but body carries no markup (${body.length} bytes)`);
  }
  return Result.succeed(undefined);
};

export const expectRealPage: BodyCheck = (body) => {
  const parsed = parseJsonObject(body);
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
  const data = parsed.success['data'];
  if (!Array.isArray(data)) return Result.fail('response has no data array');
  if (data.length !== POEMS_PER_PAGE) {
    return Result.fail(`${data.length} poems, expected the full ${POEMS_PER_PAGE}`);
  }
  if (typeof parsed.success['nextCursor'] !== 'string')
    return Result.fail('a full first page has no nextCursor');
  return Result.succeed(undefined);
};

function checkRetryAfter(res: WireHead): Result.Result<void, string> {
  const cacheControl = res.headers.get('Cache-Control') ?? '';
  if (!cacheControl.includes('no-store')) {
    return Result.fail(`429 Cache-Control "${cacheControl}" is not no-store`);
  }
  const retryAfter = res.headers.get('Retry-After');
  if (retryAfter === null) return Result.fail('429 is missing Retry-After');
  const seconds = Number(retryAfter);
  if (!Number.isInteger(seconds))
    return Result.fail(`429 Retry-After "${retryAfter}" is not an integer`);
  if (seconds < 1 || seconds > SECONDS_PER_HOUR) {
    return Result.fail(`429 Retry-After ${seconds}s outside [1, ${SECONDS_PER_HOUR}]`);
  }
  return Result.succeed(undefined);
}

export const expectRateLimited: BodyCheck = (body, res) => {
  if (res.status === 429) {
    const retry = checkRetryAfter(res);
    if (Result.isFailure(retry)) return retry;
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    const code = parsed.success['code'];
    if (code !== 'TOO_MANY_REQUESTS') return Result.fail(`429 body code is ${String(code)}`);
    return Result.succeed(undefined);
  }
  if (res.status !== 200) return Result.fail(`status ${res.status}, expected 200 or 429`);
  return Result.succeed(undefined);
};

export const expectOpenApiDocuments429: BodyCheck = (body) => {
  const parsed = parseJsonObject(body);
  if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
  const paths = parsed.success['paths'];
  if (paths === null || typeof paths !== 'object')
    return Result.fail('openapi spec has no paths object');
  const documents429 = (path: string): boolean => {
    const entry = (paths as Record<string, unknown>)[path];
    const get =
      entry && typeof entry === 'object' ? (entry as Record<string, unknown>)['get'] : undefined;
    const responses =
      get && typeof get === 'object' ? (get as Record<string, unknown>)['responses'] : undefined;
    return responses !== null && typeof responses === 'object' && '429' in responses;
  };
  if (!documents429('/poems'))
    return Result.fail('openapi spec does not document 429 on GET /poems');
  if (!documents429('/search'))
    return Result.fail('openapi spec does not document 429 on GET /search');
  return Result.succeed(undefined);
};

export const headerIncludes =
  (name: string, needle: string): BodyCheck =>
  (_body, res) => {
    const value = res.headers.get(name) ?? '';
    return value.includes(needle)
      ? Result.succeed(undefined)
      : Result.fail(`${name} "${value}" does not include "${needle}"`);
  };

export const headerPresent =
  (name: string): BodyCheck =>
  (_body, res) =>
    res.headers.get(name) === null ? Result.fail(`${name} is missing`) : Result.succeed(undefined);

export const allChecks =
  (...checks: readonly BodyCheck[]): BodyCheck =>
  (body, res) => {
    for (const check of checks) {
      const result = check(body, res);
      if (Result.isFailure(result)) return result;
    }
    return Result.succeed(undefined);
  };
