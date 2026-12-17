import { describe, expect, it } from 'vitest';

import { PUBLIC_API_URL } from '@/env';
import { API_V1_PREFIX, PRODUCTION_MCP_URL } from '@qafiyah/config';

import {
  API_DOCS_URL,
  API_EXAMPLE_COMMAND,
  CLAUDE_CODE_COMMAND,
  FREE_BURST_PER_SECOND,
  FREE_CEILING_PER_ADDRESS,
  LLMS_URL,
  OPENAPI_URL,
  RATE_LIMIT_PLANS,
} from './developer-docs';

describe('developer docs constants', () => {
  it('builds every URL from the API base', () => {
    expect(API_DOCS_URL).toBe(`${PUBLIC_API_URL}${API_V1_PREFIX}/docs`);
    expect(OPENAPI_URL).toBe(`${PUBLIC_API_URL}${API_V1_PREFIX}/openapi.json`);
    expect(LLMS_URL).toBe(`${PUBLIC_API_URL}/llms.txt`);
  });

  it('builds the example commands', () => {
    expect(API_EXAMPLE_COMMAND).toBe(
      `curl -H "x-api-key: YOUR_KEY" ${PUBLIC_API_URL}${API_V1_PREFIX}/meters`
    );
    expect(CLAUDE_CODE_COMMAND).toBe(
      `claude mcp add --transport http qafiyah ${PRODUCTION_MCP_URL}`
    );
  });

  it('holds the rate limits', () => {
    expect(RATE_LIMIT_PLANS).toEqual([
      { plan: 'anonymous', requests: 60 },
      { plan: 'free', requests: 500 },
    ]);
    expect(FREE_BURST_PER_SECOND).toBe(10);
    expect(FREE_CEILING_PER_ADDRESS).toBe(1500);
  });
});
