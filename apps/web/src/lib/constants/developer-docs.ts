import { API_URL } from '@/lib/constants/config';
import { API_V1_PREFIX, PRODUCTION_MCP_URL } from '@qafiyah/config';

export const API_DOCS_URL = `${API_URL}${API_V1_PREFIX}/docs`;
export const OPENAPI_URL = `${API_URL}${API_V1_PREFIX}/openapi.json`;
export const LLMS_URL = `${API_URL}/llms.txt`;

export const API_EXAMPLE_COMMAND = `curl -H "x-api-key: YOUR_KEY" ${API_URL}${API_V1_PREFIX}/meters`;
export const CLAUDE_CODE_COMMAND = `claude mcp add --transport http qafiyah ${PRODUCTION_MCP_URL}`;

export const RATE_LIMIT_PLANS = [
  { plan: 'anonymous', requests: 60 },
  { plan: 'free', requests: 500 },
] as const;
export const FREE_BURST_PER_SECOND = 10;
export const FREE_CEILING_PER_ADDRESS = 1500;
