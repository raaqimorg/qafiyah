import { Result } from 'effect';

import {
  allChecks,
  expectOpenApiDocuments429,
  expectRealPage,
  headerIncludes,
  headerPresent,
} from '../checks';
import { OPENAPI_SPEC, POEMS_LIST, RANDOM_POEM } from '../target';

import type { Probe, RequestBurst } from '../types';

export const rateLimitProbes: readonly Probe[] = [
  {
    url: POEMS_LIST,
    expect: 'ok',
    note: '/v1/poems with an API key returns a full page',
    check: expectRealPage,
  },
  {
    url: `${RANDOM_POEM}?option=slug`,
    expect: 'ok',
    note: '/v1/poems/random with an API key returns a real poem slug',
    check: (body) =>
      /^[a-zA-Z]{4}$/.test(body.trim())
        ? Result.succeed(undefined)
        : Result.fail(`body "${body}" is not a slug`),
  },
  {
    url: OPENAPI_SPEC,
    expect: 'ok',
    note: 'openapi spec documents the 429 on list endpoints',
    check: expectOpenApiDocuments429,
  },
  {
    url: POEMS_LIST,
    expect: 'ok',
    note: 'an anonymous client gets the same full page of /v1/poems, cacheable only by the caller',
    prodOnly: true,
    anonymousClient: true,
    check: allChecks(expectRealPage, headerIncludes('Cache-Control', 'private')),
  },
  {
    url: POEMS_LIST,
    expect: 'ok',
    note: 'responses to an anonymous client advertise the request limit',
    prodOnly: true,
    anonymousClient: true,
    check: allChecks(
      headerPresent('X-RateLimit-Limit'),
      headerPresent('X-RateLimit-Remaining'),
      headerPresent('X-RateLimit-Reset')
    ),
  },
];

export const anonymousBursts: readonly RequestBurst[] = [
  {
    note: 'an anonymous client sends /v1/poems x8, one after another so they share one connection and one address: no 5xx, every response valid, the remaining request count visibly decrements',
    url: POEMS_LIST,
    count: 8,
  },
];
