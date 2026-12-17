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
  readonly language?: string | null;
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function attempt<D>(factory: () => Promise<FetchResult<D>>): Promise<Attempt<D>> {
  try {
    const { data, error, response } = await factory();
    return {
      data,
      error,
      status: response.status,
      language: response.headers.get('content-language'),
    };
  } catch (cause) {
    return { error: cause, status: null };
  }
}

export async function safeCall<D>(factory: () => Promise<FetchResult<D>>): Promise<Attempt<D>> {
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
  const result = await safeCall(factory);
  if (result.data === undefined) throw apiFailure(result);
  return result.data.data;
}

export async function getOrNull<E extends { readonly data: unknown }>(
  factory: () => Promise<FetchResult<E>>
): Promise<E['data'] | null> {
  const result = await safeCall(factory);
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return result.data.data;
}

function inLanguage(answered: string | null | undefined, wanted: string): boolean {
  return wanted === DEFAULT_LOCALE || answered === wanted;
}

export async function getInLanguageOrNull<E extends { readonly data: unknown }>(
  language: string,
  factory: () => Promise<FetchResult<E>>
): Promise<E['data'] | null> {
  const result = await safeCall(factory);
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return inLanguage(result.language, language) ? result.data.data : null;
}

export async function getPageInLanguageOrNull<P extends { readonly data: readonly unknown[] }>(
  language: string,
  factory: () => Promise<FetchResult<P>>,
  cursor: string | undefined
): Promise<P | null> {
  const result = await safeCall(factory);
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  if (!inLanguage(result.language, language)) return null;
  if (cursor !== undefined && result.data.data.length === 0) return null;
  return result.data;
}
