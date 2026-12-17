import { Console, Effect } from 'effect';

import { requireTool, run } from './command';
import { CheckFailed } from './errors';

type ExternalLinter = {
  readonly tool: string;
  readonly args: readonly string[];
  readonly files: readonly string[];
  readonly installHint: string;
};

export const runExternalLinter = Effect.fn('runExternalLinter')(function* (linter: ExternalLinter) {
  yield* requireTool(linter.tool, linter.installHint);
  if (linter.files.length === 0) {
    return yield* new CheckFailed({ message: `${linter.tool}: no files to check` });
  }
  yield* run([linter.tool, ...linter.args, ...linter.files]);
  yield* Console.log(`${linter.tool} passed: ${linter.files.length} files.`);
});
