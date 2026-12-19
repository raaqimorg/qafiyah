import { describe, expect, it } from 'vitest';

import { currentRequestId, keepRequestId, REQUEST_ID_HEADER } from './request-id';

import type { APIContext } from 'astro';

function contextWith(headers: Record<string, string>): APIContext {
  return { request: new Request('http://localhost/', { headers }) } as APIContext;
}

describe('keepRequestId', () => {
  it('makes the request id of the page known while it renders', async () => {
    let seen: string | undefined;
    await keepRequestId(contextWith({ [REQUEST_ID_HEADER]: 'abc123' }), () => {
      seen = currentRequestId();
      return Promise.resolve(new Response(null));
    });
    expect(seen).toBe('abc123');
    expect(currentRequestId()).toBeUndefined();
  });

  it('knows no request id when the request carries none', async () => {
    let seen: string | undefined = 'unset';
    await keepRequestId(contextWith({}), () => {
      seen = currentRequestId();
      return Promise.resolve(new Response(null));
    });
    expect(seen).toBeUndefined();
  });
});
