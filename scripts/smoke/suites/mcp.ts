import { Result } from 'effect';

import { parseJson } from '../../lib/json';
import { isStatus } from '../checks/status';
import { ALL_SURFACES, GATEWAY_SURFACES } from '../surfaces';
import { MCP } from '../target';

import type { Check, Probe } from '../types';

const RPC_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
  'MCP-Protocol-Version': '2025-06-18',
} as const;

const rpc = (method: string, params: Readonly<Record<string, unknown>>): string =>
  JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });

const INITIALIZE = rpc('initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'qafiyah-smoke', version: '1' },
});
const TOOLS_LIST = rpc('tools/list', {});
const SEARCH_QUERY = 'سلام';
const SEARCH = rpc('tools/call', {
  name: 'search',
  arguments: { query: SEARCH_QUERY, sections: ['poems'] },
});

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function resultOf(body: string): Result.Result<Json, string> {
  return Result.flatMap(
    Result.mapError(parseJson(body), () => 'the body is not JSON'),
    (parsed): Result.Result<Json, string> => {
      if (!isObject(parsed)) return Result.fail('the body is not a JSON object');
      const result = parsed['result'];
      return isObject(result)
        ? Result.succeed(result)
        : Result.fail('the response has no `result` object');
    }
  );
}

const namesTheServer: Check = {
  name: 'initialize names the qafiyah server',
  run: (body) =>
    Result.flatMap(resultOf(body), (result): Result.Result<void, string> => {
      const info = result['serverInfo'];
      return isObject(info) && info['name'] === 'qafiyah'
        ? Result.succeed(undefined)
        : Result.fail('serverInfo.name is not qafiyah');
    }),
};

const listsNineReadOnlyTools: Check = {
  name: 'tools/list has nine read-only tools',
  run: (body) =>
    Result.flatMap(resultOf(body), (result): Result.Result<void, string> => {
      const tools = result['tools'];
      if (!Array.isArray(tools) || tools.length !== 9)
        return Result.fail('there are not nine tools');
      const writable = tools.filter((tool: unknown) => {
        const annotations = isObject(tool) ? tool['annotations'] : undefined;
        return !isObject(annotations) || annotations['readOnlyHint'] !== true;
      });
      return writable.length === 0
        ? Result.succeed(undefined)
        : Result.fail('a tool is not marked read-only');
    }),
};

function searchedQuery(result: Json): string | undefined {
  const content = result['content'];
  const first: unknown = Array.isArray(content) ? content[0] : undefined;
  const text = isObject(first) ? first['text'] : undefined;
  if (typeof text !== 'string') return undefined;
  const parsed = Result.getOrUndefined(parseJson(text));
  return isObject(parsed) && typeof parsed['query'] === 'string' ? parsed['query'] : undefined;
}

const searchSucceeds: Check = {
  name: 'a search answers its query without a tool error',
  run: (body) =>
    Result.flatMap(resultOf(body), (result): Result.Result<void, string> => {
      if (result['isError'] !== false) return Result.fail('the search answered a tool error');
      return searchedQuery(result) === SEARCH_QUERY
        ? Result.succeed(undefined)
        : Result.fail('the search did not answer its query');
    }),
};

const post = (body: string, headers: Readonly<Record<string, string>> = {}) =>
  ({
    url: `${MCP}/mcp`,
    method: 'POST',
    body,
    headers: { ...RPC_HEADERS, ...headers },
    host: 'mcp',
    anonymousClient: true,
  }) as const;

export const mcpProbes: readonly Probe[] = [
  {
    url: `${MCP}/healthz`,
    note: 'mcp healthz is 200',
    host: 'mcp',
    anonymousClient: true,
    checks: [isStatus(200)],
    surfaces: ['dev'],
  },
  {
    ...post(INITIALIZE),
    note: 'mcp initialize answers the server info',
    checks: [isStatus(200), namesTheServer],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(TOOLS_LIST),
    note: 'mcp tools/list answers nine read-only tools',
    checks: [isStatus(200), listsNineReadOnlyTools],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(SEARCH),
    note: 'mcp search calls the API and answers a result',
    checks: [isStatus(200), searchSucceeds],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(TOOLS_LIST, { Origin: 'https://evil.example' }),
    note: 'mcp refuses a request that carries an Origin',
    checks: [isStatus(403)],
    surfaces: ['dev', 'stack'],
  },
  {
    url: `${MCP}/mcp`,
    note: 'mcp answers GET with 405',
    host: 'mcp',
    anonymousClient: true,
    headers: { Accept: RPC_HEADERS.Accept },
    checks: [isStatus(405)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${MCP}/other`,
    note: 'the mcp host answers 404 outside /mcp',
    host: 'mcp',
    anonymousClient: true,
    checks: [isStatus(404)],
    surfaces: GATEWAY_SURFACES,
  },
];
