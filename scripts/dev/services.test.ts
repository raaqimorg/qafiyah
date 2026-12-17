import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BunServices } from '@effect/platform-bun';
import { Duration, Effect, Exit, type Scope } from 'effect';

import { type LineHandler, startWatched, waitReady } from './services';

const run = <A, E>(program: Effect.Effect<A, E, BunServices.BunServices | Scope.Scope>) =>
  Effect.runPromiseExit(Effect.scoped(program).pipe(Effect.provide(BunServices.layer)));

const readyOn =
  (word: string): LineHandler =>
  (line, markReady) =>
    line === word ? markReady('here') : Effect.void;

const alive = (pid: number) => Bun.spawnSync(['kill', '-0', String(pid)]).exitCode === 0;

describe('waitReady', () => {
  test('returns once the service prints its ready line', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const watched = yield* startWatched(
          'svc',
          ['sh', '-c', 'echo ready; sleep 30'],
          {},
          readyOn('ready')
        );
        yield* waitReady(watched);
      })
    );
    expect(Exit.isSuccess(exit)).toBe(true);
  });

  test('fails with the exit code when the service exits before it is ready', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const watched = yield* startWatched(
          'svc',
          ['sh', '-c', 'echo starting; exit 3'],
          {},
          readyOn('ready')
        );
        yield* waitReady(watched);
      })
    );
    expect(Exit.isFailure(exit)).toBe(true);
    expect(JSON.stringify(exit)).toContain('"exitCode":3');
  });

  test('passes the environment to the service', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const watched = yield* startWatched(
          'svc',
          ['sh', '-c', 'echo "$GREETING"; sleep 30'],
          { GREETING: 'hello' },
          readyOn('hello')
        );
        yield* waitReady(watched).pipe(Effect.timeout(Duration.seconds(5)));
      })
    );
    expect(Exit.isSuccess(exit)).toBe(true);
  });
});

describe('startWatched', () => {
  test('kills the service and its children when the scope closes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'services-test-'));
    const pidFile = join(dir, 'pid');
    try {
      await run(
        Effect.gen(function* () {
          const watched = yield* startWatched(
            'svc',
            ['sh', '-c', `sleep 300 & echo $! > ${pidFile}; echo ready; wait`],
            {},
            readyOn('ready')
          );
          yield* waitReady(watched);
        })
      );
      const pid = Number(await readFile(pidFile, 'utf8'));
      await Bun.sleep(200);
      expect(alive(pid)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('reports the exit code of a service that stops later', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const watched = yield* startWatched(
          'svc',
          ['sh', '-c', 'echo ready; sleep 0.2; exit 7'],
          {},
          readyOn('ready')
        );
        yield* waitReady(watched);
        return yield* watched.exited;
      })
    );
    expect(Exit.isSuccess(exit) ? exit.value : null).toBe(7);
  });
});
