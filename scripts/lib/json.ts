import { Effect, FileSystem, Schema } from 'effect';

export const decodeJson = <S extends Schema.Top>(schema: S, text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text);

export const readJson = <S extends Schema.Top>(schema: S, path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = yield* fs.readFileString(path);
    return yield* decodeJson(schema, text);
  });
