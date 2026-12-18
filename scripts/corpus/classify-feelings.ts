#!/usr/bin/env bun

import { join } from 'node:path';

import {
  Cause,
  Config,
  Console,
  Duration,
  Effect,
  FileSystem,
  Option,
  Redacted,
  Ref,
  Schedule,
  Schema,
} from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { runScript } from '../lib/run-script';

import { chat, isPeak, offPeakDollars, type Usage } from './deepseek';
import DESCRIPTIONS from './feeling-descriptions.json';
import { cleanVerse, feelingRows, loadSql } from './feeling-load';
import { classifyMessages, verifyMessages, type Feeling } from './feeling-prompts';
import { keptTags, parseClassifyReply, parseVerifyReply, type Tag } from './feeling-replies';
import { devDbLines } from './translation-store';

import type { Result } from 'effect';

const DEFAULT_DIR = 'reports/corpus/feelings';
const BATCH = 20;
const WORKERS = 16;
const ATTEMPTS = 4;
const RETRY_DELAY = Duration.seconds(2);
const BUDGET_DOLLARS = 15;
const PROGRESS_EVERY = 500;
const CLASSIFY_MAX_TOKENS = 8000;
const VERIFY_MAX_TOKENS = 2000;
const NO_USAGE: Usage = {
  prompt_cache_hit_tokens: 0,
  prompt_cache_miss_tokens: 0,
  completion_tokens: 0,
};

const VERSES_SQL = `
SELECT json_build_object('poemId', poem_id, 'position', position, 'content', content)
FROM (
  SELECT DISTINCT ON (pv.verse_id) pv.verse_id, pv.poem_id, pv.position, v.content
  FROM poem_verses pv
  JOIN poems p ON p.id = pv.poem_id
  JOIN poets pt ON pt.id = p.poet_id
  JOIN eras e ON e.id = p.era_id
  JOIN verses v ON v.id = pv.verse_id
  WHERE e.slug IN ('jahili', 'islami', 'umawi', 'abbasi', 'andalusi')
    AND NOT p.is_hidden AND NOT pt.is_hidden AND p.variant_of_id IS NULL
    AND v.content ~ '^[^*]*[^*[:space:]][^*]*\\*[^*]*[^*[:space:]][^*]*$'
  ORDER BY pv.verse_id, pv.poem_id, pv.position
) verse
ORDER BY verse_id`;

const FEELINGS_SQL = `
SELECT json_build_object('slug', slug, 'name', name, 'wheelName', coalesce(wheel_name, ''))
FROM feelings
ORDER BY id`;

const UsageSchema = Schema.Struct({
  prompt_cache_hit_tokens: Schema.Number,
  prompt_cache_miss_tokens: Schema.Number,
  completion_tokens: Schema.Number,
});
const TagSchema = Schema.Tuple([Schema.String, Schema.Number]);
const PairSchema = Schema.Tuple([Schema.String, Schema.String]);
const FeelingLine = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  wheelName: Schema.String,
});
const VerseLine = Schema.Struct({
  poemId: Schema.Number,
  position: Schema.Number,
  content: Schema.String,
});
const ClassifyEntry = Schema.Struct({
  items: Schema.Array(Schema.String),
  answers: Schema.Array(Schema.Array(TagSchema)),
  usage: UsageSchema,
});
const VerifyEntry = Schema.Struct({
  items: Schema.Array(PairSchema),
  answers: Schema.Array(Schema.Boolean),
  usage: UsageSchema,
});
const Results = Schema.Record(Schema.String, Schema.Array(TagSchema));

type Pair = readonly [verse: string, slug: string];
type Answered<Answer> = { readonly answers: readonly Answer[]; readonly usage: Usage };
type Pass<Item, Answer, E, R> = {
  readonly name: string;
  readonly path: string;
  readonly ask: (items: readonly Item[]) => Effect.Effect<Answered<Answer>, E, R>;
};

const pairKey = ([verse, slug]: Pair): string => `${verse}\t${slug}`;

const addUsage = (a: Usage, b: Usage): Usage => ({
  prompt_cache_hit_tokens: a.prompt_cache_hit_tokens + b.prompt_cache_hit_tokens,
  prompt_cache_miss_tokens: a.prompt_cache_miss_tokens + b.prompt_cache_miss_tokens,
  completion_tokens: a.completion_tokens + b.completion_tokens,
});

function chunks<Item>(items: readonly Item[]): (readonly Item[])[] {
  return Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) =>
    items.slice(index * BATCH, (index + 1) * BATCH)
  );
}

const fromReply = <A>(result: Result.Result<A, string>) =>
  Effect.fromResult(result).pipe(Effect.mapError((message) => new CheckFailed({ message })));

const failureMessage = (cause: Cause.Cause<unknown>): string => {
  const error = Cause.findErrorOption(cause);
  return error._tag === 'Some' && error.value instanceof Error
    ? error.value.message
    : Cause.pretty(cause);
};

const peakNow = Effect.map(
  Effect.clockWith((clock) => clock.currentTimeMillis),
  (millis) => isPeak(new Date(millis))
);

const readLines = <S extends Schema.Top>(schema: S, path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(path))) return [];
    const lines = (yield* fs.readFileString(path)).split('\n').filter((line) => line !== '');
    return yield* Effect.forEach(lines, (line) => decodeJson(schema, line));
  });

const readResults = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(path))) return new Map<string, readonly Tag[]>();
    const results = yield* decodeJson(Results, yield* fs.readFileString(path));
    return new Map<string, readonly Tag[]>(Object.entries(results));
  });

const readFeelings = (dir: string) =>
  Effect.gen(function* () {
    const descriptions: Readonly<Record<string, string>> = DESCRIPTIONS;
    const lines = yield* readLines(FeelingLine, join(dir, 'feelings.jsonl'));
    return yield* Effect.forEach(lines, (feeling) => {
      const description = descriptions[feeling.slug];
      return description === undefined
        ? Effect.fail(new CheckFailed({ message: `no description for ${feeling.slug}` }))
        : Effect.succeed<Feeling>({ ...feeling, description });
    });
  });

const runPass = <Item, Answer, E, R>(
  pass: Pass<Item, Answer, E, R>,
  todo: readonly Item[],
  spent: Ref.Ref<Usage>
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const jobs = chunks(todo);
    const stopped = yield* Ref.make('');
    const done = yield* Ref.make(0);
    const runJob = (items: readonly Item[]) =>
      Effect.gen(function* () {
        if ((yield* Ref.get(stopped)) !== '') return;
        if (yield* peakNow) return yield* Ref.set(stopped, 'peak hours started');
        const { answers, usage } = yield* pass
          .ask(items)
          .pipe(Effect.retry({ times: ATTEMPTS - 1, schedule: Schedule.exponential(RETRY_DELAY) }));
        yield* fs.writeFileString(pass.path, `${JSON.stringify({ items, answers, usage })}\n`, {
          flag: 'a',
        });
        const total = yield* Ref.updateAndGet(spent, (sum) => addUsage(sum, usage));
        const count = yield* Ref.updateAndGet(done, (sum) => sum + 1);
        if (offPeakDollars(total) > BUDGET_DOLLARS)
          yield* Ref.set(stopped, `the budget of $${BUDGET_DOLLARS} is spent`);
        if (count % PROGRESS_EVERY === 0)
          yield* Console.log(`${pass.name}: ${count}/${jobs.length} batches`);
      }).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.failCause(cause)
            : Console.error(`${pass.name}: a batch failed: ${failureMessage(cause)}`)
        )
      );
    yield* Effect.forEach(jobs, runJob, { concurrency: WORKERS, discard: true });
    const reason = yield* Ref.get(stopped);
    if (reason !== '') yield* Console.log(`${pass.name}: ${reason}, stopping`);
    const finished = yield* Ref.get(done);
    yield* Console.log(
      `${pass.name}: ${finished}/${jobs.length} batches, $${offPeakDollars(yield* Ref.get(spent)).toFixed(2)} at off-peak prices`
    );
    return finished === jobs.length;
  });

const dirArgument = Argument.String('dir').pipe(
  Argument.withDescription('The working folder'),
  Argument.withDefault(DEFAULT_DIR)
);

const resultsArgument = Argument.String('results').pipe(
  Argument.withDescription('The results JSON file')
);

const exportRows = Command.make(
  'export',
  { dir: dirArgument },
  Effect.fn(function* ({ dir }) {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory(dir, { recursive: true });
    const verses = yield* devDbLines(VERSES_SQL);
    const feelings = yield* devDbLines(FEELINGS_SQL);
    yield* fs.writeFileString(join(dir, 'verses.jsonl'), `${verses.join('\n')}\n`);
    yield* fs.writeFileString(join(dir, 'feelings.jsonl'), `${feelings.join('\n')}\n`);
    yield* Console.log(
      `exported ${verses.length} verse rows and ${feelings.length} feelings to ${dir}`
    );
  })
);

const classify = Command.make(
  'classify',
  { results: resultsArgument, dir: dirArgument },
  Effect.fn(function* ({ results: resultsPath, dir }) {
    const fs = yield* FileSystem.FileSystem;
    const configured = yield* Config.option(Config.Redacted('DEEPSEEK_API_KEY'));
    if (Option.isNone(configured) || Redacted.value(configured.value) === '') {
      return yield* new CheckFailed({ message: 'set DEEPSEEK_API_KEY' });
    }
    const key = configured.value;
    if (yield* peakNow) {
      return yield* new CheckFailed({ message: 'these are peak hours, run again later' });
    }
    const feelings = yield* readFeelings(dir);
    const slugs = new Set(feelings.map((feeling) => feeling.slug));
    const results = yield* readResults(resultsPath);
    const verses = yield* readLines(VerseLine, join(dir, 'verses.jsonl'));
    const texts = [...new Set(verses.map((verse) => cleanVerse(verse.content)))].filter(
      (text) => !results.has(text)
    );
    if (texts.length === 0) {
      return yield* Console.log(`every verse text already has a result in ${resultsPath}`);
    }
    yield* Console.log(`${texts.length} verse texts to classify`);

    const classifyPath = join(dir, 'classify.jsonl');
    const verifyPath = join(dir, 'verify.jsonl');
    const classifyEntries = readLines(ClassifyEntry, classifyPath);
    const verifyEntries = readLines(VerifyEntry, verifyPath);
    const spent = yield* Ref.make(
      [...(yield* classifyEntries), ...(yield* verifyEntries)].reduce(
        (sum, entry) => addUsage(sum, entry.usage),
        NO_USAGE
      )
    );

    const tagged = new Set((yield* classifyEntries).flatMap((entry) => entry.items));
    const classified = yield* runPass(
      {
        name: 'classify',
        path: classifyPath,
        ask: (items: readonly string[]) =>
          Effect.gen(function* () {
            const reply = yield* chat(Redacted.value(key), {
              ...classifyMessages(feelings, items),
              maxTokens: CLASSIFY_MAX_TOKENS,
            });
            const answers = yield* fromReply(
              parseClassifyReply(reply.content, items.length, slugs)
            );
            return { answers, usage: reply.usage };
          }),
      },
      texts.filter((text) => !tagged.has(text)),
      spent
    );
    if (!classified) {
      return yield* new CheckFailed({
        message: 'the classify pass is incomplete, run again to resume',
      });
    }

    const tags = new Map(
      (yield* classifyEntries).flatMap((entry) =>
        entry.items.map((text, index) => [text, entry.answers[index] ?? []] as const)
      )
    );
    const pairs = texts.flatMap((text) =>
      (tags.get(text) ?? [])
        .filter(([, strength]) => strength === 2)
        .map(([slug]): Pair => [text, slug])
    );
    const checked = new Set(
      (yield* verifyEntries).flatMap((entry) => entry.items.map((pair) => pairKey(pair)))
    );
    const verified = yield* runPass(
      {
        name: 'verify',
        path: verifyPath,
        ask: (items: readonly Pair[]) =>
          Effect.gen(function* () {
            const messages = yield* fromReply(verifyMessages(feelings, items));
            const reply = yield* chat(Redacted.value(key), {
              ...messages,
              maxTokens: VERIFY_MAX_TOKENS,
            });
            const answers = yield* fromReply(parseVerifyReply(reply.content, items.length));
            return { answers, usage: reply.usage };
          }),
      },
      pairs.filter((pair) => !checked.has(pairKey(pair))),
      spent
    );
    if (!verified) {
      return yield* new CheckFailed({
        message: 'the verify pass is incomplete, run again to resume',
      });
    }

    const confirmed = new Set(
      (yield* verifyEntries).flatMap((entry) =>
        entry.items.filter((_, index) => entry.answers[index] === true).map((pair) => pairKey(pair))
      )
    );
    for (const text of texts)
      results.set(
        text,
        keptTags(tags.get(text) ?? [], (slug) => confirmed.has(pairKey([text, slug])))
      );
    yield* fs.writeFileString(resultsPath, JSON.stringify(Object.fromEntries(results)));
    yield* fs.remove(classifyPath);
    yield* fs.remove(verifyPath, { force: true });
    const withFeeling = texts.filter((text) => (results.get(text) ?? []).length > 0).length;
    yield* Console.log(
      `added ${texts.length} verse texts, ${withFeeling} with a feeling, to ${resultsPath} (${results.size} in all)`
    );
  })
);

const writeSql = Command.make(
  'sql',
  { results: resultsArgument, dir: dirArgument },
  Effect.fn(function* ({ results: resultsPath, dir }) {
    const fs = yield* FileSystem.FileSystem;
    const feelings = new Set(
      (yield* readLines(FeelingLine, join(dir, 'feelings.jsonl'))).map((feeling) => feeling.slug)
    );
    const { rows, unclassified } = yield* fromReply(
      feelingRows(
        yield* readLines(VerseLine, join(dir, 'verses.jsonl')),
        yield* readResults(resultsPath),
        feelings
      )
    );
    const out = join(dir, 'feelings.sql');
    yield* fs.writeFileString(out, loadSql(rows));
    yield* Console.log(`${rows.length} verse feelings written to ${out}`);
    if (unclassified > 0)
      yield* Console.log(`${unclassified} verse rows have no result yet, run classify to add them`);
  })
);

const classifyFeelings = Command.make('classify-feelings').pipe(
  Command.withSubcommands([exportRows, classify, writeSql])
);

runScript(Command.run(classifyFeelings, { version: '1' }));
