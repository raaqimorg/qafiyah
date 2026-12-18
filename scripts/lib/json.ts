import { Effect, FileSystem, Predicate, Result, Schema } from 'effect';

export const decodeJson = <S extends Schema.Top>(schema: S, text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text);

export const readJson = <S extends Schema.Top>(schema: S, path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = yield* fs.readFileString(path);
    return yield* decodeJson(schema, text);
  });

const decodeUnknownJson = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown));

export const parseJson = (text: string): Result.Result<unknown, string> =>
  Result.mapError(decodeUnknownJson(text), (issue) => issue.message);

const CODE_FENCE_START = /^```[a-z]*\n?/;
const CODE_FENCE_END = /\n?```$/;

export const parseModelReply = (text: string): Result.Result<unknown, string> =>
  parseJson(text.trim().replace(CODE_FENCE_START, '').replace(CODE_FENCE_END, ''));

export const parseJsonObject = (
  text: string
): Result.Result<Readonly<Record<string, unknown>>, string> =>
  Result.flatMap(
    Result.mapError(parseJson(text), () => 'body did not parse as JSON'),
    (parsed) =>
      Predicate.isObject(parsed) && !Array.isArray(parsed)
        ? Result.succeed({ ...parsed })
        : Result.fail('body is not a JSON object')
  );
