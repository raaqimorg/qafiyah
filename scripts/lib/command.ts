import { Effect, Option, Ref, Stdio as StdioService, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { CommandFailed, ToolMissing } from './errors';
import { ROOT } from './root';

type CommandOptions = {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly stdin?: string;
};

const display = (argv: readonly string[]): string => argv.join(' ');

type Stdio = 'inherit' | 'pipe';

const build = (
  argv: readonly string[],
  options: CommandOptions,
  stdio: Stdio,
  stderr: Stdio = stdio
) => {
  const [cmd = '', ...args] = argv;
  return ChildProcess.make(cmd, args, {
    cwd: options.cwd ?? ROOT,
    ...(options.env === undefined ? {} : { env: { ...options.env }, extendEnv: true }),
    stdin:
      options.stdin === undefined ? stdio : Stream.make(new TextEncoder().encode(options.stdin)),
    stdout: stdio,
    stderr,
    detached: stdio === 'pipe',
  });
};

const spawnFailed = (argv: readonly string[]) => (cause: { readonly message: string }) =>
  new CommandFailed({
    message: `${display(argv)} could not start: ${cause.message}`,
    command: display(argv),
    exitCode: -1,
  });

export const exitCodeOf = Effect.fn('exitCodeOf')(function* (
  argv: readonly string[],
  options: CommandOptions = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner
    .exitCode(build(argv, options, 'inherit'))
    .pipe(Effect.mapError(spawnFailed(argv)));
  return Number(code);
});

export const run = Effect.fn('run')(function* (
  argv: readonly string[],
  options: CommandOptions = {}
) {
  const code = yield* exitCodeOf(argv, options);
  if (code !== 0) {
    return yield* new CommandFailed({
      message: `${display(argv)} exited with code ${code}`,
      command: display(argv),
      exitCode: code,
    });
  }
});

export type Captured = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

const collect = <E>(stream: Stream.Stream<Uint8Array, E>): Effect.Effect<string, E> =>
  stream.pipe(Stream.decodeText(), Stream.mkString);

export const capture = Effect.fn('capture')(function* (
  argv: readonly string[],
  options: CommandOptions = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(build(argv, options, 'pipe'));
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [collect(handle.stdout), collect(handle.stderr), handle.exitCode],
        { concurrency: 'unbounded' }
      );
      return { exitCode: Number(exitCode), stdout, stderr } satisfies Captured;
    })
  ).pipe(Effect.mapError(spawnFailed(argv)));
});

export const output = Effect.fn('output')(function* (
  argv: readonly string[],
  options: CommandOptions = {}
) {
  const result = yield* capture(argv, options);
  if (result.exitCode !== 0) {
    const detail = result.stderr.trim();
    return yield* new CommandFailed({
      message: `${display(argv)} exited with code ${result.exitCode}${detail === '' ? '' : `: ${detail}`}`,
      command: display(argv),
      exitCode: result.exitCode,
    });
  }
  return result.stdout;
});

export const which = (tool: string): Effect.Effect<Option.Option<string>> =>
  Effect.sync(() => Option.fromNullishOr(Bun.which(tool)));

export const requireTool = Effect.fn('requireTool')(function* (tool: string, installHint: string) {
  const path = yield* which(tool);
  if (Option.isNone(path)) {
    return yield* new ToolMissing({ message: `${tool} is not installed (${installHint})`, tool });
  }
  return path.value;
});

export const runTeeStderr = Effect.fn('runTeeStderr')(function* (
  argv: readonly string[],
  options: CommandOptions = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const stdio = yield* StdioService.Stdio;
  const seen = yield* Ref.make('');
  const decoder = new TextDecoder();
  const exitCode = yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(build(argv, options, 'inherit', 'pipe'));
      yield* handle.stderr.pipe(
        Stream.tap((chunk) =>
          Ref.update(seen, (text) => text + decoder.decode(chunk, { stream: true })).pipe(
            Effect.andThen(Stream.run(Stream.make(chunk), stdio.stderr()))
          )
        ),
        Stream.runDrain
      );
      return Number(yield* handle.exitCode);
    })
  ).pipe(Effect.mapError(spawnFailed(argv)));
  return { exitCode, stderr: yield* Ref.get(seen) };
});
