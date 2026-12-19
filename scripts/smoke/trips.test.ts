import { describe, expect, test } from 'bun:test';

import { Result } from 'effect';

import { TRIP_BUDGETS, loggedRequest, matchedSpans, tripQueries } from './trips';

describe('loggedRequest', () => {
  test('reads the request id and the cache status of the first nginx line', () => {
    const line = JSON.stringify({ source: 'nginx', request_id: 'abc', cache_status: 'MISS' });
    expect(Result.getOrThrow(loggedRequest([line]))).toEqual({
      requestId: 'abc',
      cacheStatus: 'MISS',
    });
  });

  test('fails while no line has arrived', () => {
    expect(Result.isFailure(loggedRequest([]))).toBe(true);
  });

  test('fails on a line without a request id', () => {
    expect(Result.isFailure(loggedRequest([JSON.stringify({ source: 'nginx' })]))).toBe(true);
  });
});

describe('matchedSpans', () => {
  test('adds the matched spans of every span set of every trace', () => {
    expect(
      matchedSpans({
        traces: [{ spanSets: [{ matched: 2 }, { matched: 3 }] }, { spanSet: { matched: 1 } }],
      })
    ).toBe(6);
  });

  test('counts nothing when no trace matched', () => {
    expect(matchedSpans({})).toBe(0);
  });
});

describe('tripQueries', () => {
  test('a website or API request is joined to its API spans by the request id', () => {
    expect(tripQueries('web', 'abc').apiCalls).toBe(
      '{ resource.service.name = "api" && span.request_id = "abc" && kind = server }'
    );
  });

  test('an MCP request is joined through its tool span, whose trace holds the API spans', () => {
    expect(tripQueries('mcp', 'abc').queries).toBe(
      '{ resource.service.name = "mcp" && span.request_id = "abc" } >> { resource.service.name = "api" && name = "query" }'
    );
  });

  test('the pool checks of reused connections are counted apart from the queries', () => {
    expect(tripQueries('web', 'abc').poolChecks).toBe(
      '{ resource.service.name = "api" && span.request_id = "abc" && kind = server } >> { name = "pool check" }'
    );
  });
});

describe('TRIP_BUDGETS', () => {
  test('each budget names a distinct route', () => {
    const keys = TRIP_BUDGETS.map(
      (budget) => `${budget.host} ${budget.path} ${budget.tool?.name ?? ''}`
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});
