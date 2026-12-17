import { err, ok, type Result } from 'neverthrow';
import * as v from 'valibot';

import { type PoemSlug, poemSlugSchema } from '@/lib/api/brands';
import { API_RANDOM_POEM_PATH } from '@qafiyah/config';

const RANDOM_POEM_TIMEOUT_MILLISECONDS = 5000;

export type RandomPoemError =
  | {
      readonly kind: 'network';
      readonly url: string;
      readonly message: string;
      readonly name?: string;
    }
  | { readonly kind: 'rate_limited'; readonly url: string }
  | { readonly kind: 'http_error'; readonly url: string; readonly status: number }
  | { readonly kind: 'empty_response'; readonly url: string }
  | {
      readonly kind: 'invalid_slug';
      readonly url: string;
      readonly raw: string;
      readonly issues: readonly string[];
    };

export function buildRandomPoemUrl(baseUrl: string): string {
  return `${baseUrl}${API_RANDOM_POEM_PATH}?option=slug`;
}

function timeoutSignal(milliseconds: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(
    () => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')),
    milliseconds
  );
  return controller.signal;
}

export async function fetchRandomPoemText(
  baseUrl: string,
  signal: AbortSignal = timeoutSignal(RANDOM_POEM_TIMEOUT_MILLISECONDS),
  headers?: Readonly<Record<string, string>>
): Promise<Result<string, RandomPoemError>> {
  const url = buildRandomPoemUrl(baseUrl);
  try {
    const response = await fetch(url, headers ? { signal, headers } : { signal });
    if (response.status === 429) return err({ kind: 'rate_limited', url });
    if (!response.ok) return err({ kind: 'http_error', url, status: response.status });
    const text = (await response.text()).trim();
    if (!text) return err({ kind: 'empty_response', url });
    return ok(text);
  } catch (cause) {
    return err({
      kind: 'network',
      url,
      message: cause instanceof Error ? cause.message : String(cause),
      ...(cause instanceof Error && cause.name ? { name: cause.name } : {}),
    });
  }
}

const RANDOM_POEM_ATTEMPT_COUNT = 3;
const RANDOM_POEM_RETRY_BASE_MILLISECONDS = 150;
const RANDOM_POEM_ATTEMPT_TIMEOUT_MILLISECONDS = 3000;
const RANDOM_POEM_TOTAL_BUDGET_MILLISECONDS = 7000;

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onDone = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onDone);
      resolve();
    };
    const timer = setTimeout(onDone, milliseconds);
    signal.addEventListener('abort', onDone, { once: true });
  });
}

async function fetchRandomPoemSlugOnce(
  baseUrl: string,
  signal?: AbortSignal,
  headers?: Readonly<Record<string, string>>
): Promise<Result<PoemSlug, RandomPoemError>> {
  const textResult = await fetchRandomPoemText(baseUrl, signal, headers);
  if (textResult.isErr()) return err(textResult.error);
  const slug = textResult.value;
  const parsed = v.safeParse(poemSlugSchema, slug);
  if (!parsed.success) {
    return err({
      kind: 'invalid_slug',
      url: buildRandomPoemUrl(baseUrl),
      raw: slug,
      issues: parsed.issues.map((i) => i.message),
    });
  }
  return ok(parsed.output);
}

export type RandomPoemRetryOptions = {
  readonly attemptCount?: number;
  readonly backoffBaseMilliseconds?: number;
  readonly attemptTimeoutMilliseconds?: number;
  readonly totalBudgetMilliseconds?: number;
  readonly headers?: Readonly<Record<string, string>>;
};

export async function fetchRandomPoemSlug(
  baseUrl: string,
  options: RandomPoemRetryOptions = {}
): Promise<Result<PoemSlug, RandomPoemError>> {
  const {
    attemptCount = RANDOM_POEM_ATTEMPT_COUNT,
    backoffBaseMilliseconds = RANDOM_POEM_RETRY_BASE_MILLISECONDS,
    attemptTimeoutMilliseconds = RANDOM_POEM_ATTEMPT_TIMEOUT_MILLISECONDS,
    totalBudgetMilliseconds = RANDOM_POEM_TOTAL_BUDGET_MILLISECONDS,
    headers,
  } = options;

  const startedAt = Date.now();
  const deadline = timeoutSignal(totalBudgetMilliseconds);
  const attemptSignal = () =>
    timeoutSignal(
      Math.max(
        0,
        Math.min(attemptTimeoutMilliseconds, totalBudgetMilliseconds - (Date.now() - startedAt))
      )
    );

  let result = await fetchRandomPoemSlugOnce(baseUrl, attemptSignal(), headers);
  for (let attempt = 1; attempt < attemptCount && result.isErr() && !deadline.aborted; attempt++) {
    await delay(backoffBaseMilliseconds * 2 ** (attempt - 1), deadline);
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- the deadline may fire during the delay above
    if (deadline.aborted) break;
    result = await fetchRandomPoemSlugOnce(baseUrl, attemptSignal(), headers);
  }
  return result;
}
