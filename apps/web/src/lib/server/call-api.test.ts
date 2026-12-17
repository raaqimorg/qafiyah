import { describe, expect, it, vi } from 'vitest';

import { isTransientNetworkError } from '@/lib/observability/is-transient-network-error';
import { SSR_NETWORK_RETRY_COUNT } from '@/lib/server/call-api';
import { failure, ok, okInLocale } from '@/test/api-results';

import {
  getInLanguageOrNull,
  getOrNull,
  getPageInLanguageOrNull,
  isNotFoundStatus,
  unwrap,
} from './call-api';

describe('unwrap', () => {
  it('returns the inner data on success', async () => {
    expect(await unwrap(() => Promise.resolve(ok({ data: [1, 2, 3] })))).toEqual([1, 2, 3]);
  });

  it('throws on any error status', async () => {
    await expect(unwrap(() => Promise.resolve(failure(500)))).rejects.toThrow();
  });
});

describe('getOrNull', () => {
  it('returns the inner data on success', async () => {
    expect(await getOrNull(() => Promise.resolve(ok({ data: { name: 'x' } })))).toEqual({
      name: 'x',
    });
  });

  it('returns null on a 404', async () => {
    expect(await getOrNull(() => Promise.resolve(failure(404)))).toBeNull();
  });

  it('returns null on a 400 (a malformed slug is a missing resource, not a 500)', async () => {
    expect(await getOrNull(() => Promise.resolve(failure(400)))).toBeNull();
  });

  it('throws on a 500 (a genuine server error is not a missing resource)', async () => {
    await expect(getOrNull(() => Promise.resolve(failure(500)))).rejects.toThrow();
  });

  it('rethrows when the request never got an answer', async () => {
    await expect(getOrNull(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  });
});

describe('getInLanguageOrNull', () => {
  it('returns the inner data when the answer is in the language', async () => {
    expect(
      await getInLanguageOrNull('en', () =>
        Promise.resolve(okInLocale({ data: { name: 'x' } }, 'en'))
      )
    ).toEqual({ name: 'x' });
  });

  it('returns null when the answer falls back to Arabic', async () => {
    expect(
      await getInLanguageOrNull('en', () =>
        Promise.resolve(okInLocale({ data: { name: 'x' } }, 'ar'))
      )
    ).toBeNull();
  });

  it('trusts an Arabic answer whatever language header it carries, as Arabic pages did before translations', async () => {
    expect(
      await getInLanguageOrNull('ar', () => Promise.resolve(ok({ data: { name: 'x' } })))
    ).toEqual({ name: 'x' });
  });

  it('returns null on a 404', async () => {
    expect(await getInLanguageOrNull('en', () => Promise.resolve(failure(404)))).toBeNull();
  });
});

describe('getPageInLanguageOrNull', () => {
  const page = (language: string) =>
    Promise.resolve(
      okInLocale({ data: [1], nextCursor: null, previousCursor: null, totalCount: 1 }, language)
    );

  it('returns the page when the answer is in the language', async () => {
    expect((await getPageInLanguageOrNull('en', () => page('en'), undefined))?.data).toEqual([1]);
  });

  it('returns null when the answer falls back to Arabic', async () => {
    expect(await getPageInLanguageOrNull('en', () => page('ar'), undefined)).toBeNull();
  });

  it('trusts an Arabic page whatever language header it carries', async () => {
    const unlabeled = Promise.resolve(
      ok({ data: [1], nextCursor: null, previousCursor: null, totalCount: 1 })
    );
    expect((await getPageInLanguageOrNull('ar', () => unlabeled, undefined))?.data).toEqual([1]);
  });
});

describe('transient retry', () => {
  const bunConnectionError = (): Error =>
    Object.assign(new Error('Unable to connect.'), {
      code: 'ConnectionRefused',
    });

  it('retries a transient connection blip and resolves once the api recovers', async () => {
    const factory = vi
      .fn<() => Promise<ReturnType<typeof ok<{ data: string }>>>>()
      .mockRejectedValueOnce(bunConnectionError())
      .mockResolvedValueOnce(ok({ data: 'ok' }));
    expect(await unwrap(factory)).toBe('ok');
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('gives up after exhausting retries and rethrows the transient error', async () => {
    const factory = vi
      .fn<() => Promise<ReturnType<typeof ok<{ data: string }>>>>()
      .mockRejectedValue(bunConnectionError());
    await expect(unwrap(factory)).rejects.toThrow('Unable to connect.');
    expect(factory).toHaveBeenCalledTimes(3);
  });

  it('does not retry an HTTP error, which carries a status', async () => {
    const factory = vi
      .fn<() => Promise<ReturnType<typeof failure>>>()
      .mockResolvedValue(failure(500));
    await expect(unwrap(factory)).rejects.toThrow();
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

describe('safeCall retry coverage', () => {
  it('retries an AbortError and a TimeoutError as transient', async () => {
    for (const name of ['AbortError', 'TimeoutError'] as const) {
      const factory = vi
        .fn<() => Promise<ReturnType<typeof ok<{ data: string }>>>>()
        .mockRejectedValueOnce(new DOMException('x', name))
        .mockResolvedValueOnce(ok({ data: 'ok' }));
      expect(await unwrap(factory)).toBe('ok');
      expect(factory).toHaveBeenCalledTimes(2);
    }
  });

  it('never retries more than the real retry constant plus the first attempt', async () => {
    const factory = vi
      .fn<() => Promise<ReturnType<typeof ok<{ data: string }>>>>()
      .mockRejectedValue(
        Object.assign(new Error('Unable to connect.'), { code: 'ConnectionRefused' })
      );
    await expect(unwrap(factory)).rejects.toThrow();
    expect(factory).toHaveBeenCalledTimes(1 + SSR_NETWORK_RETRY_COUNT);
  });

  it('classifies an abort and a timeout as transient in the shared predicate', () => {
    expect(isTransientNetworkError(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isTransientNetworkError(new DOMException('x', 'TimeoutError'))).toBe(true);
  });
});

describe('isNotFoundStatus', () => {
  it('treats a missing resource (404) and a malformed slug (400) as not-found', () => {
    expect(isNotFoundStatus(404)).toBe(true);
    expect(isNotFoundStatus(400)).toBe(true);
  });

  it('does not swallow genuine server errors', () => {
    expect(isNotFoundStatus(500)).toBe(false);
    expect(isNotFoundStatus(503)).toBe(false);
  });

  it('does not treat a transport failure, which has no status, as not-found', () => {
    expect(isNotFoundStatus(null)).toBe(false);
  });
});
