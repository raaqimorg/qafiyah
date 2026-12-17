import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./published-locales', () => ({ findPublishedLocales: vi.fn() }));

import { findPublishedLocales } from './published-locales';
import { routeLocale } from './route-locale';

import type { APIContext, MiddlewareNext } from 'astro';

const load = vi.mocked(findPublishedLocales);

function run(
  path: string,
  page = new Response('page', { headers: { 'Cache-Control': 'public' } })
) {
  const context = { url: new URL(`https://qafiyah.com${path}`), locals: {} } as APIContext;
  const next = vi.fn<MiddlewareNext>(async () => page);
  const response = routeLocale(context, next) as Promise<Response>;
  return { context, next, response };
}

beforeEach(() => {
  load.mockReset();
});

describe('routeLocale', () => {
  it('serves a published English page with the page file of its Arabic twin', async () => {
    load.mockResolvedValue(['en']);
    const { context, next, response } = run('/en/poets?q=x');
    await response;
    expect(next).toHaveBeenCalledWith('/poets?q=x');
    expect(context.locals.locale).toBe('en');
  });

  it('answers 503 for an English page when the published locales are unknown', async () => {
    load.mockResolvedValue(null);
    const { next, response } = run('/en/poets');
    const result = await response;
    expect(result.status).toBe(503);
    expect(result.headers.get('Cache-Control')).toBe('no-store');
    expect(next).not.toHaveBeenCalled();
  });

  it('answers an English error page path with the 404 in English', async () => {
    load.mockResolvedValue(['en']);
    const { context, next, response } = run('/en/500');
    await response;
    expect(next).toHaveBeenCalledWith();
    expect(context.locals.locale).toBe('en');
  });

  it('serves an unpublished locale as the page it names, which is a 404', async () => {
    load.mockResolvedValue([]);
    const { next, response } = run('/en/poets');
    await response;
    expect(next).toHaveBeenCalledWith();
  });

  it('keeps an Arabic page out of every cache when the published locales are unknown', async () => {
    load.mockResolvedValue(null);
    const result = await run('/poets').response;
    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('no-store');
  });

  it('leaves the cache header of an Arabic page alone when the locales are known', async () => {
    load.mockResolvedValue(['en']);
    const result = await run('/poets').response;
    expect(result.headers.get('Cache-Control')).toBe('public');
  });

  it('never asks for the locales on a path that is not a page', async () => {
    await run('/api/v1/poems').response;
    expect(load).not.toHaveBeenCalled();
  });
});
