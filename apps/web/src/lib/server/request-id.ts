import { AsyncLocalStorage } from 'node:async_hooks';

import type { MiddlewareHandler } from 'astro';

export const REQUEST_ID_HEADER = 'x-request-id';

const requestIds = new AsyncLocalStorage<string>();

export const keepRequestId = ((context, next) => {
  const requestId = context.request.headers.get(REQUEST_ID_HEADER);
  return requestId === null ? next() : requestIds.run(requestId, next);
}) satisfies MiddlewareHandler;

export function currentRequestId(): string | undefined {
  return requestIds.getStore();
}
