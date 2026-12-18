import { Result } from 'effect';

import { parseJson } from '../../lib/json';
import { isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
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

const listsEveryProbedTool: Check = {
  name: 'tools/list names exactly the probed tools, all read-only',
  run: (body) =>
    Result.flatMap(resultOf(body), (result): Result.Result<void, string> => {
      const tools = result['tools'];
      if (!Array.isArray(tools)) return Result.fail('tools is not an array');
      const names = tools.map((tool: unknown) => (isObject(tool) ? tool['name'] : undefined));
      const unprobed = names.filter((name) => !MCP_TOOL_NAMES.includes(String(name)));
      const missing = MCP_TOOL_NAMES.filter((name) => !names.includes(name));
      if (unprobed.length > 0) return Result.fail(`tools with no probe: ${unprobed.join(', ')}`);
      if (missing.length > 0) return Result.fail(`probed tools not listed: ${missing.join(', ')}`);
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

const call = (name: string, args: Json): string => rpc('tools/call', { name, arguments: args });

function toolText(body: string): Result.Result<{ isError: unknown; text: string }, string> {
  return Result.flatMap(resultOf(body), (result) => {
    const content = result['content'];
    const first: unknown = Array.isArray(content) ? content[0] : undefined;
    const text = isObject(first) ? first['text'] : undefined;
    return typeof text === 'string'
      ? Result.succeed({ isError: result['isError'], text })
      : Result.fail('the result has no text content');
  });
}

const toolAnswers = (needle: string): Check => ({
  name: `the tool answers JSON that names ${needle}`,
  run: (body) =>
    Result.flatMap(toolText(body), ({ isError, text }): Result.Result<void, string> => {
      if (isError !== false) return Result.fail(`the tool answered an error: ${text}`);
      if (!isObject(Result.getOrUndefined(parseJson(text))))
        return Result.fail('the tool text is not a JSON object');
      return text.includes(needle)
        ? Result.succeed(undefined)
        : Result.fail(`the tool text does not name ${needle}`);
    }),
});

const toolRefuses: Check = {
  name: 'the tool answers a tool error',
  run: (body) =>
    Result.flatMap(toolText(body), ({ isError }): Result.Result<void, string> =>
      isError === true ? Result.succeed(undefined) : Result.fail('isError is not true')
    ),
};

const rpcError = (code: number): Check => ({
  name: `JSON-RPC error ${code}`,
  run: (body) => {
    const parsed = parseJson(body);
    if (Result.isFailure(parsed)) return Result.fail('the body is not JSON');
    const error = isObject(parsed.success) ? parsed.success['error'] : undefined;
    return isObject(error) && error['code'] === code
      ? Result.succeed(undefined)
      : Result.fail(`the body has no error with code ${code}`);
  },
});

const [poem] = FIXTURE_POET.poems;

const tools: readonly (readonly [string, Json, string])[] = [
  ['get_poem', { slug: poem }, poem],
  ['get_poet', { slug: FIXTURE_POET.slug }, FIXTURE_POET.slug],
  ['get_random_poem', {}, '"slug"'],
  ['list_poems', { poet: [FIXTURE_POET.slug] }, poem],
  ['list_poets', { era: ['jahili'] }, '"poemCount"'],
  ['list_terms', { taxonomy: 'meters' }, 'altawil'],
  ['list_feelings', {}, 'alhuzn'],
  ['list_feeling_verses', { slug: 'alhuzn' }, 'alhuzn'],
  ['search', { query: SEARCH_QUERY, sections: ['poems'] }, SEARCH_QUERY],
];

export const MCP_TOOL_NAMES: readonly string[] = tools.map(([name]) => name);

const toolProbes: readonly Probe[] = tools
  .filter(([name]) => name !== 'search')
  .map(([name, args, needle]) => ({
    ...post(call(name, args)),
    note: `mcp ${name} answers a result`,
    checks: [isStatus(200), toolAnswers(needle)],
    surfaces: ALL_SURFACES,
  }));

export const mcpProbes: readonly Probe[] = [
  ...toolProbes,
  {
    ...post(call('get_poem', { slug: 'zzzz' })),
    note: 'mcp get_poem of a slug no poem has answers a tool error',
    checks: [isStatus(200), toolRefuses],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(call('get_poem', { slug: 'bad' })),
    note: 'mcp get_poem of a malformed slug answers a tool error',
    checks: [isStatus(200), toolRefuses],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(call('no_such_tool', {})),
    note: 'mcp refuses an unknown tool with -32602',
    checks: [isStatus(200), rpcError(-32602)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(rpc('no/such/method', {})),
    note: 'mcp refuses an unknown method with -32601',
    checks: [isStatus(200), rpcError(-32601)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post('{not json'),
    note: 'mcp refuses malformed JSON with -32700',
    checks: [isStatus(400), rpcError(-32700)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(TOOLS_LIST, { Accept: 'text/html' }),
    note: 'mcp refuses a client that accepts neither JSON nor an event stream',
    checks: [isStatus(406)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(TOOLS_LIST, { 'Content-Type': 'text/plain' }),
    note: 'mcp refuses a body that is not JSON by its content type',
    checks: [isStatus(415)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(TOOLS_LIST, { 'MCP-Protocol-Version': '1999-01-01' }),
    note: 'mcp refuses an unknown protocol version',
    checks: [isStatus(400)],
    surfaces: ALL_SURFACES,
  },
  {
    ...post(rpc('tools/list', { padding: 'a'.repeat(70_000) })),
    note: 'the mcp host refuses a body past 64 KB',
    checks: [isStatus(413)],
    surfaces: GATEWAY_SURFACES,
  },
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
    note: 'mcp tools/list answers exactly the probed tools, all read-only',
    checks: [isStatus(200), listsEveryProbedTool],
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
