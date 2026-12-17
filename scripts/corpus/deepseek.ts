import { Duration, Effect, Schema } from 'effect';
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http';

const URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-flash';
const TIMEOUT_MS = 300_000;
const PEAK_HOURS_UTC: readonly (readonly [from: number, to: number])[] = [
  [1, 4],
  [6, 10],
];
const OFF_PEAK_DOLLARS_PER_MILLION = {
  prompt_cache_hit_tokens: 0.003,
  prompt_cache_miss_tokens: 0.15,
  completion_tokens: 0.6,
} as const;

export type Usage = {
  readonly prompt_cache_hit_tokens: number;
  readonly prompt_cache_miss_tokens: number;
  readonly completion_tokens: number;
};

export type ChatRequest = {
  readonly system: string;
  readonly user: string;
  readonly maxTokens: number;
};

type Reply = { readonly content: string; readonly usage: Usage };

class DeepSeekFailed extends Schema.TaggedError<DeepSeekFailed>()('DeepSeekFailed', {
  message: Schema.String,
}) {}

const TokenCount = Schema.optionalKey(Schema.Number);

const ReplyBody = Schema.Struct({
  choices: Schema.NonEmptyArray(
    Schema.Struct({ message: Schema.Struct({ content: Schema.String }) })
  ),
  usage: Schema.optionalKey(
    Schema.Struct({
      prompt_cache_hit_tokens: TokenCount,
      prompt_cache_miss_tokens: TokenCount,
      completion_tokens: TokenCount,
    })
  ),
});

export const chat = (key: string, request: ChatRequest) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* HttpClientRequest.post(URL).pipe(
      HttpClientRequest.setHeader('Authorization', `Bearer ${key}`),
      HttpClientRequest.bodyJsonUnsafe({
        model: MODEL,
        reasoning_effort: 'none',
        temperature: 0,
        response_format: { type: 'json_object' },
        max_tokens: request.maxTokens,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
      }),
      client.execute
    );
    if (response.status < 200 || response.status >= 300) {
      return yield* new DeepSeekFailed({ message: `DeepSeek answered ${response.status}` });
    }
    const body = yield* HttpClientResponse.schemaBodyJson(ReplyBody)(response);
    const reply: Reply = {
      content: body.choices[0].message.content,
      usage: {
        prompt_cache_hit_tokens: body.usage?.prompt_cache_hit_tokens ?? 0,
        prompt_cache_miss_tokens: body.usage?.prompt_cache_miss_tokens ?? 0,
        completion_tokens: body.usage?.completion_tokens ?? 0,
      },
    };
    return reply;
  }).pipe(
    Effect.timeoutOrElse({
      duration: Duration.millis(TIMEOUT_MS),
      orElse: () =>
        Effect.fail(new DeepSeekFailed({ message: `no answer within ${TIMEOUT_MS}ms` })),
    }),
    Effect.catchTags({
      HttpClientError: (error) => Effect.fail(new DeepSeekFailed({ message: error.message })),
      SchemaError: (error) =>
        Effect.fail(new DeepSeekFailed({ message: `the reply has no message: ${error.message}` })),
    })
  );

export function isPeak(now: Date): boolean {
  const weekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
  const hour = now.getUTCHours();
  return weekday && PEAK_HOURS_UTC.some(([from, to]) => hour >= from && hour < to);
}

export function offPeakDollars(usage: Usage): number {
  return (
    (usage.prompt_cache_hit_tokens * OFF_PEAK_DOLLARS_PER_MILLION.prompt_cache_hit_tokens +
      usage.prompt_cache_miss_tokens * OFF_PEAK_DOLLARS_PER_MILLION.prompt_cache_miss_tokens +
      usage.completion_tokens * OFF_PEAK_DOLLARS_PER_MILLION.completion_tokens) /
    1_000_000
  );
}
