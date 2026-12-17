import { isTransientNetworkError } from '@/lib/observability/is-transient-network-error';
import { DEFAULT_LOCALE } from '@qafiyah/config';

export const SSR_NETWORK_RETRY_COUNT = 2;
const SSR_RETRY_BASE_DELAY_MILLISECONDS = 50;
const SSR_RETRY_MAX_DELAY_MILLISECONDS = 300;

const NOT_FOUND_STATUSES: ReadonlySet<number> = new Set([400, 404]);

export function isNotFoundStatus(status: number | null): boolean {
  return status !== null && NOT_FOUND_STATUSES.has(status);
}

type FetchResult<D> = {
  readonly data?: D | undefined;
  readonly error?: unknown;
  readonly response: Response;
};

type Attempt<D> = {
  readonly data?: D | undefined;
  readonly error?: unknown;
  readonly status: number | null;
  readonly locale?: string | null;
};

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

async function attempt<D>(factory: () => Promise<FetchResult<D>>): Promise<Attempt<D>> {
  try {
    const { data, error, response } = await factory();
    return {
      data,
      error,
      status: response.status,
      locale: response.headers.get('content-language'),
    };
  } catch (cause) {
    return { error: cause, status: null };
  }
}

export async function callApi<D>(factory: () => Promise<FetchResult<D>>): Promise<Attempt<D>> {
  let result = await attempt(factory);
  for (
    let tries = 0;
    result.status === null &&
    result.error !== undefined &&
    isTransientNetworkError(result.error) &&
    tries < SSR_NETWORK_RETRY_COUNT;
    tries += 1
  ) {
    await delay(
      Math.min(SSR_RETRY_BASE_DELAY_MILLISECONDS * 2 ** tries, SSR_RETRY_MAX_DELAY_MILLISECONDS)
    );
    result = await attempt(factory);
  }
  return result;
}

export function apiFailure(result: Attempt<unknown>): Error {
  if (result.error instanceof Error) return result.error;
  return new Error(`API request failed with status ${result.status ?? 'no response'}`);
}

export async function unwrap<E extends { readonly data: unknown }>(
  factory: () => Promise<FetchResult<E>>
): Promise<E['data']> {
  const result = await callApi(factory);
  if (result.data === undefined) throw apiFailure(result);
  return result.data.data;
}

export function cursorParam(cursor: string | undefined): { readonly cursor?: string } {
  return cursor === undefined ? {} : { cursor };
}

export async function fetchCursorPage<P extends { readonly data: readonly unknown[] }>(
  cursor: string | undefined,
  factory: () => Promise<FetchResult<P>>
): Promise<P | null> {
  const result = await callApi(factory);
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  if (cursor !== undefined && result.data.data.length === 0) return null;
  return result.data;
}

function isInLocale(answeredLocale: string | null | undefined, requestedLocale: string): boolean {
  return requestedLocale === DEFAULT_LOCALE || answeredLocale === requestedLocale;
}

export async function findInLocale<E extends { readonly data: unknown }>(
  locale: string,
  factory: () => Promise<FetchResult<E>>
): Promise<E['data'] | null> {
  const result = await callApi(factory);
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return isInLocale(result.locale, locale) ? result.data.data : null;
}
