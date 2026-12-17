import { Runtime, Schema } from 'effect';

export class CommandFailed extends Schema.TaggedError<CommandFailed>()('CommandFailed', {
  message: Schema.String,
  command: Schema.String,
  exitCode: Schema.Number,
}) {
  override readonly [Runtime.errorExitCode] = this.exitCode > 0 ? this.exitCode : 1;
}

export class ToolMissing extends Schema.TaggedError<ToolMissing>()('ToolMissing', {
  message: Schema.String,
  tool: Schema.String,
}) {}

export class CheckFailed extends Schema.TaggedError<CheckFailed>()('CheckFailed', {
  message: Schema.String,
}) {}

export class UsageError extends Schema.TaggedError<UsageError>()('UsageError', {
  message: Schema.String,
}) {}
