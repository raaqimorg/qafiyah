import { Console, Effect, FileSystem } from 'effect';

import { CheckFailed } from './errors';

type GeneratedFileInput = {
  readonly out: string;
  readonly rendered: string;
  readonly summary: string;
  readonly remedy: readonly string[];
  readonly check: boolean;
};

export const writeOrCheckGeneratedFile = Effect.fn('writeOrCheckGeneratedFile')(function* (
  input: GeneratedFileInput
) {
  const fs = yield* FileSystem.FileSystem;
  if (!input.check) {
    yield* fs.writeFileString(input.out, input.rendered);
    yield* Console.log(`wrote ${input.out} (${input.summary})`);
    return;
  }
  const exists = yield* fs.exists(input.out);
  const current = exists ? yield* fs.readFileString(input.out) : '';
  if (current !== input.rendered) {
    return yield* new CheckFailed({
      message: [`${input.out} is out of date.`, '', ...input.remedy, ''].join('\n'),
    });
  }
  yield* Console.log(`${input.out} is current: ${input.summary}.`);
});
