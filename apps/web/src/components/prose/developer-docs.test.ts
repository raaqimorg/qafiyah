import { describe, expect, it } from 'vitest';

import { PUBLIC_API_URL } from '@/env';
import { API_V1_PREFIX } from '@qafiyah/config';

import {
  API_DOCS_URL,
  API_EXAMPLE_COMMAND,
  FREE_PER_SECOND_REQUEST_LIMIT,
  FREE_HOURLY_IP_REQUEST_LIMIT,
  LLMS_URL,
  OPENAPI_URL,
  PLAN_REQUEST_LIMITS,
} from './developer-docs';

describe('developer docs constants', () => {
  it('builds every URL from the API base', () => {
    expect(API_DOCS_URL).toBe(`${PUBLIC_API_URL}${API_V1_PREFIX}/docs`);
    expect(OPENAPI_URL).toBe(`${PUBLIC_API_URL}${API_V1_PREFIX}/openapi.json`);
    expect(LLMS_URL).toBe(`${PUBLIC_API_URL}/llms.txt`);
  });

  it('builds the example command', () => {
    expect(API_EXAMPLE_COMMAND).toBe(
      `curl -H "x-api-key: YOUR_KEY" ${PUBLIC_API_URL}${API_V1_PREFIX}/meters`
    );
  });

  it('holds the rate limits', () => {
    expect(PLAN_REQUEST_LIMITS).toEqual([
      { plan: 'anonymous', hourlyRequestLimit: 60 },
      { plan: 'free', hourlyRequestLimit: 500 },
    ]);
    expect(FREE_PER_SECOND_REQUEST_LIMIT).toBe(10);
    expect(FREE_HOURLY_IP_REQUEST_LIMIT).toBe(1500);
  });
});
