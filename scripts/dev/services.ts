import { Clock, Console, Deferred, Duration, Effect, Option, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import { CommandFailed } from '../lib/errors';
import { cyan, green, red } from '../lib/paint';
import { ROOT } from '../lib/root';

import { textLines } from './progress';
import { say, startStage, timeSince } from './terminal';

const SHUTDOWN_GRACE_MS = 5000;

export type Env = Readonly<Record<string, string>>;

export const spawnPiped = (argv: readonly [string, ...string[]], env: Env) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const [command, ...args] = argv;
    return yield* spawner.spawn(
      ChildProcess.make(command, args, {
        cwd: ROOT,
        env: { ...env },
        extendEnv: true,
        stdout: 'pipe',
        stderr: 'pipe',
        detached: true,
        forceKillAfter: Duration.millis(SHUTDOWN_GRACE_MS),
      })
    );
  });

export type Watched = {
  readonly name: string;
  readonly ready: Effect.Effect<void>;
  readonly exited: Effect.Effect<number>;
};

export type LineHandler = (
  line: string,
  markReady: (text: string) => Effect.Effect<void>
) => Effect.Effect<void>;

export const startWatched = (
  name: string,
  argv: readonly [string, ...string[]],
  env: Env,
  handle: LineHandler
) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const ready = yield* Deferred.make<void>();
    const proc = yield* spawnPiped(argv, env);
    const markReady = (where: string) =>
      Effect.gen(function* () {
        if (yield* Deferred.isDone(ready)) return;
        yield* say(`${green('✓')} ${name} ready → ${cyan(where)} ${yield* timeSince(started)}`);
        yield* Deferred.succeed(ready, undefined);
      });
    yield* Stream.merge(textLines(proc.stdout), textLines(proc.stderr)).pipe(
      Stream.runForEach((line) => handle(line, markReady)),
      Effect.ignore,
      Effect.forkScoped
    );
    const watched: Watched = {
      name,
      ready: Deferred.await(ready),
      exited: proc.exitCode.pipe(
        Effect.map(Number),
        Effect.orElseSucceed(() => 1)
      ),
    };
    return watched;
  });

export const waitReady = (watched: Watched) =>
  Effect.scoped(
    Effect.gen(function* () {
      const stage = yield* startStage(`${watched.name} starting`, false);
      const outcome = yield* Effect.raceFirst(
        watched.ready.pipe(Effect.as(Option.none<number>())),
        watched.exited.pipe(Effect.map(Option.some))
      );
      yield* stage.clear;
      if (Option.isNone(outcome)) return;
      const code = outcome.value;
      yield* Console.log(`${red('✗')} ${watched.name} exited before starting (code ${code})`);
      return yield* new CommandFailed({
        message: `${watched.name} did not start`,
        command: watched.name,
        exitCode: code === 0 ? 1 : code,
      });
    })
  );
