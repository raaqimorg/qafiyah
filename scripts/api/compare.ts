#!/usr/bin/env bun

import { SQL } from 'bun';
import { Config, Console, Duration, Effect, FileSystem, Option, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http';

import { serviceUrls } from '../dev/service-urls';
import { CheckFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

import {
  type Captured,
  type Difference,
  KEPT_HEADERS,
  diffCaptured,
  maskAccountBody,
  percentile,
  summarize,
  type Timing,
} from './compare-core';

type Target = {
  readonly path: string;
  readonly group: string;
  readonly statusOnly?: boolean;
};

const Page = Schema.Struct({
  data: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
  nextCursor: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
type Page = typeof Page.Type;

const Facets = Schema.Struct({
  data: Schema.Struct({
    meters: Schema.Array(Schema.Struct({ slug: Schema.String })),
  }),
});

const CreatedUser = Schema.Struct({ id: Schema.Number });
const ApiKeyList = Schema.Struct({ apiKeys: Schema.Array(Schema.Struct({ id: Schema.Number })) });
const CreatedSession = Schema.Struct({ id: Schema.String });

const EMPTY_PAGE: Page = { data: [] };

class RequestFailed extends Schema.TaggedError<RequestFailed>()('RequestFailed', {
  message: Schema.String,
}) {}

class QueryFailed extends Schema.TaggedError<QueryFailed>()('QueryFailed', {
  message: Schema.String,
}) {}

const TAXONOMIES = ['meters', 'rhymes', 'eras', 'themes', 'collections', 'poem-types'] as const;
const POEM_FILTERS = [
  ['meter', 'meters'],
  ['theme', 'themes'],
  ['rhyme', 'rhymes'],
  ['era', 'eras'],
  ['collection', 'collections'],
] as const;

type SendInit = {
  readonly method?: 'GET' | 'POST' | 'DELETE';
  readonly json?: unknown;
};

type Sent = Captured & { readonly ms: number };

const makeContext = (apiKey: string, baseA: string) => {
  const send = (base: string, path: string, init: SendInit = {}) =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const request = HttpClientRequest.make(init.method ?? 'GET')(`${base}${path}`, {
        headers: { 'x-api-key': apiKey },
      });
      const body =
        init.json === undefined ? request : HttpClientRequest.bodyJsonUnsafe(request, init.json);
      const [duration, captured] = yield* Effect.timed(
        client
          .execute(body)
          .pipe(
            Effect.flatMap((response) =>
              response.text.pipe(Effect.map((text) => ({ response, text })))
            )
          )
      );
      const kept: Record<string, string> = {};
      for (const name of KEPT_HEADERS) {
        const value = captured.response.headers[name];
        if (value !== undefined) kept[name] = value;
      }
      const sent: Sent = {
        status: captured.response.status,
        headers: kept,
        body: captured.text,
        ms: Duration.toMillis(duration),
      };
      return sent;
    }).pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
      Effect.mapError((error) => new RequestFailed({ message: `${base}${path}: ${error.message}` }))
    );

  const getOk = <S extends Schema.Top>(schema: S, path: string) =>
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const response = yield* client.get(`${baseA}${path}`, { headers: { 'x-api-key': apiKey } });
      if (response.status < 200 || response.status >= 300) return Option.none();
      return Option.some(yield* HttpClientResponse.schemaBodyJson(schema)(response));
    }).pipe(
      Effect.mapError(
        (error) => new RequestFailed({ message: `${baseA}${path}: ${error.message}` })
      )
    );

  const page = (path: string) =>
    getOk(Page, path).pipe(Effect.map(Option.getOrElse(() => EMPTY_PAGE)));

  const firstMeter = (path: string) =>
    getOk(Facets, path).pipe(
      Effect.map((facets) =>
        Option.flatMap(facets, (found) => Option.fromNullishOr(found.data.meters[0]?.slug))
      )
    );

  return { send, page, firstMeter };
};

type Context = ReturnType<typeof makeContext>;

const cursorOf = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const LAST_BY_ID = cursorOf({ before: 2_147_483_647 });
const LAST_POETS = cursorOf({ before: { poemCount: -1, nameSort: '', id: 0 } });

function withCursor(path: string, cursor: string | null | undefined): string[] {
  if (cursor === null || cursor === undefined || cursor === '') return [];
  return [`${path}${path.includes('?') ? '&' : '?'}cursor=${cursor}`];
}

const slugsOf = (rows: readonly Record<string, unknown>[], take: number): string[] =>
  rows.slice(0, take).map((row) => String(row['slug']));

const SlugRows = Schema.Array(Schema.Struct({ slug: Schema.String }));

const corpusSql = Effect.acquireRelease(
  Effect.sync(() => new SQL(serviceUrls(process.env).corpusDatabase)),
  (sql) => Effect.promise(() => sql.close())
);

const specialSlugs = (ctx: Context) =>
  Effect.scoped(
    Effect.gen(function* () {
      const sql = yield* corpusSql;
      const column = (query: string) =>
        Effect.tryPromise({
          try: (): Promise<unknown> => sql.unsafe(query),
          catch: (error) => new QueryFailed({ message: `${query}: ${String(error)}` }),
        }).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(SlugRows)),
          Effect.map((rows) => rows.map((row) => row.slug))
        );
      const found: Target[] = [];
      for (const slug of yield* column(
        'SELECT slug FROM public.poem_former_slugs ORDER BY slug LIMIT 5'
      )) {
        found.push({ path: `/v1/poems/${slug}`, group: 'poem former slug redirect' });
      }
      for (const slug of yield* column(
        'SELECT slug FROM public.poet_former_slugs ORDER BY slug LIMIT 5'
      )) {
        found.push({ path: `/v1/poets/${slug}`, group: 'poet former slug redirect' });
      }
      for (const slug of yield* column(
        'SELECT slug FROM public.poems WHERE variant_of_id IS NOT NULL AND NOT is_hidden ORDER BY id LIMIT 10'
      )) {
        found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, a variant' });
      }
      for (const slug of yield* column(
        'SELECT p.slug FROM public.poems p WHERE EXISTS (SELECT 1 FROM public.poems r WHERE r.variant_of_id = p.id) AND NOT p.is_hidden ORDER BY p.id LIMIT 10'
      )) {
        found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, has variants' });
      }
      for (const slug of yield* column(
        'SELECT p.slug FROM public.poems p WHERE EXISTS (SELECT 1 FROM public.related_poems r WHERE r.poem_id = p.id) AND NOT p.is_hidden ORDER BY p.id LIMIT 10'
      )) {
        found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, has related poems' });
      }
      for (const slug of yield* column(
        'SELECT slug FROM public.poets WHERE is_hidden ORDER BY slug LIMIT 3'
      )) {
        found.push(
          { path: `/v1/poets/${slug}`, group: 'hidden poet' },
          { path: `/v1/poems?poet=${slug}`, group: 'hidden poet' },
          { path: `/v1/poems/facets?poet=${slug}`, group: 'hidden poet' }
        );
      }
      for (const slug of yield* column(
        'SELECT slug FROM public.poems WHERE is_hidden ORDER BY slug LIMIT 3'
      )) {
        found.push({ path: `/v1/poems/${slug}`, group: 'hidden poem' });
      }
      for (const slug of yield* column(
        'SELECT p.slug FROM public.poets p JOIN public.poet_stats s ON s.id = p.id ORDER BY s.poem_count DESC LIMIT 5'
      )) {
        const meter = yield* ctx.firstMeter(`/v1/poems/facets?poet=${slug}`);
        found.push(
          { path: `/v1/poems?poet=${slug}`, group: 'poems list: largest poets' },
          { path: `/v1/poems/facets?poet=${slug}`, group: 'poem facets: largest poets' }
        );
        if (Option.isSome(meter)) {
          const filtered = `/v1/poems?poet=${slug}&meter=${meter.value}`;
          const second = withCursor(filtered, (yield* ctx.page(filtered)).nextCursor);
          found.push(...second.map((path) => ({ path, group: 'poems list: largest poets' })), {
            path: `/v1/poems/facets?poet=${slug}&meter=${meter.value}`,
            group: 'poem facets: largest poets',
          });
        }
      }
      return found;
    })
  );

const targets = (ctx: Context) =>
  Effect.gen(function* () {
    const out: Target[] = [];
    const add = (group: string, ...paths: string[]) => {
      for (const path of paths) out.push({ path, group });
    };
    add(
      'site',
      '/',
      '/healthz',
      '/llms.txt',
      '/robots.txt',
      '/.well-known/security.txt',
      '/favicon.ico'
    );
    add('site', '/v1/openapi.json', '/v1/docs', '/nope');
    add('go redirect', '/go/x', '/go/telegram', '/go/github', '/go/raaqim');
    for (const kind of TAXONOMIES) {
      const list = yield* ctx.page(`/v1/${kind}`);
      add('taxonomy list', `/v1/${kind}`);
      add('taxonomy detail', ...slugsOf(list.data, 100).map((slug) => `/v1/${kind}/${slug}`));
      add('taxonomy unknown', `/v1/${kind}/zzzzz`);
    }

    const poems = yield* ctx.page('/v1/poems');
    const secondPoems = yield* ctx.page(
      withCursor('/v1/poems', poems.nextCursor)[0] ?? '/v1/poems'
    );
    add(
      'poems list, no filter',
      '/v1/poems',
      ...withCursor('/v1/poems', poems.nextCursor),
      ...withCursor('/v1/poems', secondPoems.nextCursor),
      ...withCursor('/v1/poems', LAST_BY_ID)
    );
    add('poems count', '/v1/poems/count');
    const slugs = yield* ctx.page('/v1/poems/slugs');
    add(
      'poem slugs',
      '/v1/poems/slugs',
      ...withCursor('/v1/poems/slugs', slugs.nextCursor),
      ...withCursor('/v1/poems/slugs', LAST_BY_ID)
    );
    add('poems list, bad input', '/v1/poems?cursor=0', '/v1/poems?meter=BAD', '/v1/poems?page=2');
    for (const [param, list] of POEM_FILTERS) {
      const terms = slugsOf((yield* ctx.page(`/v1/${list}`)).data, 3);
      for (const term of terms) {
        const path = `/v1/poems?${param}=${term}`;
        add('poems list, one value, first page', path);
        add(
          'poems list, one value, second page',
          ...withCursor(path, (yield* ctx.page(path)).nextCursor)
        );
        add('poems list, one value, last page', ...withCursor(path, LAST_BY_ID));
      }
      const [first, second, third] = terms;
      if (first !== undefined && second !== undefined) {
        const both = `${param}=${first}&${param}=${second}`;
        add('poems list, two values, first page', `/v1/poems?${both}`);
        add('poems list, two values, last page', ...withCursor(`/v1/poems?${both}`, LAST_BY_ID));
        if (third !== undefined)
          add('poems list, two values, first page', `/v1/poems?${both}&${param}=${third}`);
      }
      add(
        'poems list, matches nothing',
        `/v1/poems?${param}=zzzzz`,
        `/v1/poems?${param}=zzzzz&${param}=yyyyy`
      );
    }
    const meters = slugsOf((yield* ctx.page('/v1/meters')).data, 2);
    const themes = slugsOf((yield* ctx.page('/v1/themes')).data, 2);
    const rhymes = slugsOf((yield* ctx.page('/v1/rhymes')).data, 40);
    const rarest = rhymes.slice(-2);
    add(
      'poems list, several filters',
      `/v1/poems?meter=${meters[0]}&theme=${themes[0]}`,
      `/v1/poems?meter=${meters[0]}&meter=${meters[1]}&theme=${themes[0]}&theme=${themes[1]}`,
      `/v1/poems?meter=${meters[0]}&meter=${meters[1]}&rhyme=${rarest[0]}&rhyme=${rarest[1]}&theme=${themes[0]}&theme=${themes[1]}`,
      `/v1/poems?meter=${meters[0]}&rhyme=zzzzz`
    );

    const poets = yield* ctx.page('/v1/poets');
    add(
      'poets list',
      '/v1/poets',
      ...withCursor('/v1/poets', poets.nextCursor),
      ...withCursor('/v1/poets', LAST_POETS)
    );
    for (const era of slugsOf((yield* ctx.page('/v1/eras')).data, 20))
      add('poets list', `/v1/poets?era=${era}`);
    add('poet slugs', '/v1/poets/slugs', ...withCursor('/v1/poets/slugs', LAST_BY_ID));
    add('poet unknown', '/v1/poets/zzzz');
    for (const poet of slugsOf(poets.data, 30)) {
      add('poet detail', `/v1/poets/${poet}`);
      add('poems list, one poet', `/v1/poems?poet=${poet}`);
      add('poem facets', `/v1/poems/facets?poet=${poet}`);
    }
    add(
      'poem facets, errors',
      '/v1/poems/facets',
      '/v1/poems/facets?poet=Zzzz',
      '/v1/poems/facets?poet=abc'
    );
    for (const list of [poems, secondPoems, yield* ctx.page(`/v1/poems?cursor=${LAST_BY_ID}`)]) {
      add('poem detail', ...slugsOf(list.data, 30).map((slug) => `/v1/poems/${slug}`));
    }
    add('poem unknown', '/v1/poems/zzzz');
    add(
      'search',
      '/v1/search?query=%D8%AD%D8%A8',
      '/v1/search?query=&sections=poets&era=jahili',
      '/v1/search?query=&sections=poems&era=jahili'
    );
    out.push(
      { path: '/v1/poems/random', group: 'random poem', statusOnly: true },
      { path: '/v1/poems/random?option=shareText', group: 'random poem', statusOnly: true },
      ...(yield* specialSlugs(ctx))
    );
    const seen = new Set<string>();
    return out.filter((target) => !seen.has(target.path) && seen.add(target.path) !== undefined);
  });

const decodeBody = <S extends Schema.Top>(schema: S, step: string, sent: Sent) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(sent.body).pipe(
    Effect.mapError(
      () => new RequestFailed({ message: `${step} answered ${sent.status} with ${sent.body}` })
    )
  );

const accountFlow = (ctx: Context, base: string, tag: string) =>
  Effect.gen(function* () {
    const email = `compare-${Date.now()}-${tag}@example.test`;
    const json = (method: 'POST' | 'DELETE', path: string, body: unknown) =>
      ctx.send(base, path, { method, json: body });
    const user = yield* json('POST', '/account/users', {
      provider: 'github',
      providerUserId: email,
      email,
      displayName: 'Compare',
      avatarUrl: null,
    });
    const userId = (yield* decodeBody(CreatedUser, 'create user', user)).id;
    const noKeys = yield* ctx.send(base, `/account/users/${userId}/api-keys`);
    const created = yield* json('POST', '/account/api-keys', { userId, label: 'compare' });
    const listed = yield* ctx.send(base, `/account/users/${userId}/api-keys`);
    const keyId = (yield* decodeBody(ApiKeyList, 'list keys', listed)).apiKeys[0]?.id ?? 0;
    const revoked = yield* ctx.send(base, `/account/api-keys/${keyId}?userId=${userId}`, {
      method: 'DELETE',
    });
    const afterRevoke = yield* ctx.send(base, `/account/users/${userId}/api-keys`);
    const session = yield* json('POST', '/account/sessions', { userId });
    const sessionId = (yield* decodeBody(CreatedSession, 'create session', session)).id;
    const resolved = yield* json('POST', '/account/sessions/resolve', { id: sessionId });
    const deleted = yield* json('POST', '/account/sessions/revoke', { id: sessionId });
    const gone = yield* json('POST', '/account/sessions/resolve', { id: sessionId });
    const deletedAll = yield* json('DELETE', '/account/sessions', { userId });
    const recased = yield* json('POST', '/account/users', {
      provider: 'github',
      providerUserId: email,
      email: email.toUpperCase(),
      displayName: null,
      avatarUrl: null,
    });
    const steps = [
      user,
      noKeys,
      created,
      listed,
      revoked,
      afterRevoke,
      session,
      resolved,
      deleted,
      gone,
      deletedAll,
      recased,
    ];
    return steps.map((step): Captured => ({
      status: step.status,
      headers: step.headers,
      body: maskAccountBody(step.body),
    }));
  });

const timeTarget = (ctx: Context, a: string, b: string, runs: number, target: Target) =>
  Effect.gen(function* () {
    const first = yield* ctx.send(a, target.path);
    const second = yield* ctx.send(b, target.path);
    const differences = diffCaptured(target.path, first, second, target.statusOnly === true);
    const timesA: number[] = [];
    const timesB: number[] = [];
    for (let run = 0; run < runs; run += 1) {
      if (run % 2 === 0) {
        timesA.push((yield* ctx.send(a, target.path)).ms);
        timesB.push((yield* ctx.send(b, target.path)).ms);
      } else {
        timesB.push((yield* ctx.send(b, target.path)).ms);
        timesA.push((yield* ctx.send(a, target.path)).ms);
      }
    }
    const timing: Timing = { path: target.path, group: target.group, a: timesA, b: timesB };
    return { differences, timing };
  });

const fixed = (value: number) => value.toFixed(1);

const compare = Command.make(
  'compare',
  {
    a: Flag.String('a').pipe(Flag.withDescription('Base URL of build A')),
    b: Flag.String('b').pipe(Flag.withDescription('Base URL of build B')),
    runs: Flag.Int('runs').pipe(
      Flag.withDescription('Timed runs per endpoint on each build'),
      Flag.withSchema(Schema.Int.check(Schema.isGreaterThan(0))),
      Flag.withDefault(10)
    ),
    out: Flag.String('out').pipe(Flag.withDescription('Write the results as JSON'), Flag.optional),
  },
  Effect.fn(function* ({ a, b, runs, out }) {
    const apiKey = yield* Config.String('STATIC_API_KEY_INTERNAL').pipe(Config.withDefault(''));
    const ctx = makeContext(apiKey, a);
    const list = yield* targets(ctx);
    yield* Console.log(`${list.length} endpoints, ${runs} timed runs each on both builds`);
    const measured = yield* Effect.forEach(list, (target) => timeTarget(ctx, a, b, runs, target));
    const differences: Difference[] = measured.flatMap((entry) => entry.differences);
    const timings = measured.map((entry) => entry.timing);

    const flowA = yield* accountFlow(ctx, a, 'a');
    const flowB = yield* accountFlow(ctx, b, 'b');
    for (const [index, step] of flowA.entries()) {
      const other = flowB[index];
      if (other !== undefined) {
        differences.push(...diffCaptured(`account step ${index + 1}`, step, other, false));
      }
    }

    const groups = summarize(timings);
    const ratios = timings
      .map((timing) => percentile(timing.b, 50) / Math.max(percentile(timing.a, 50), 0.001))
      .toSorted((x, y) => x - y);
    yield* Console.log(
      [
        `\n${differences.length} differences`,
        ...differences
          .slice(0, 40)
          .map(
            (difference) =>
              `  ${difference.path} [${difference.field}]\n    a: ${difference.a}\n    b: ${difference.b}`
          ),
        '\n| Endpoint group | URLs | A p50 ms | B p50 ms | A p95 ms | B p95 ms | B / A |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...groups.map(
          (group) =>
            `| ${group.group} | ${group.urls} | ${fixed(group.aP50)} | ${fixed(group.bP50)} | ${fixed(group.aP95)} | ${fixed(group.bP95)} | ${group.ratio.toFixed(2)} |`
        ),
        `\nmedian per-endpoint B / A: ${percentile(ratios, 50).toFixed(2)}`,
      ].join('\n')
    );
    if (Option.isSome(out)) {
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(
        out.value,
        JSON.stringify({ a, b, runs, differences, groups, timings }, null, 1)
      );
      yield* Console.log(`wrote ${out.value}`);
    }
    if (differences.length > 0) {
      return yield* new CheckFailed({
        message: `${differences.length} differences between A and B`,
      });
    }
  })
);

runScript(Command.run(compare, { version: '1' }));
