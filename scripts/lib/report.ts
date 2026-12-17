import { Console, Effect } from 'effect';

import { CheckFailed } from './errors';

type ReportInput = {
  readonly title: string;
  readonly lines: readonly string[];
  readonly rule?: readonly string[];
  readonly ok: string;
};

export const reportViolations = (input: ReportInput): Effect.Effect<void, CheckFailed> =>
  input.lines.length === 0
    ? Console.log(input.ok)
    : Effect.fail(
        new CheckFailed({
          message: [
            `${input.title}\n`,
            ...input.lines.map((line) => `  ${line}`),
            ...(input.rule === undefined ? [] : ['', ...input.rule, '']),
          ].join('\n'),
        })
      );
