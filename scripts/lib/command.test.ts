import { describe, expect, test } from 'bun:test';

import { BunServices } from '@effect/platform-bun';
import { Effect, Exit } from 'effect';

import { capture, output, requireTool, run } from './command';

const exec = <A, E>(effect: Effect.Effect<A, E, BunServices.BunServices>) =>
  Effect.runPromiseExit(effect.pipe(Effect.provide(BunServices.layer)));

const failure = (exit: Exit.Exit<unknown, unknown>): unknown =>
  Exit.isFailure(exit)
    ? exit.cause.reasons.map((reason) => (reason._tag === 'Fail' ? reason.error : reason))[0]
    : undefined;

describe('output', () => {
  test('returns the standard output of a command that succeeds', async () => {
    const exit = await exec(output(['sh', '-c', 'printf hello']));
    expect(exit).toEqual(Exit.succeed('hello'));
  });

  test('fails with CommandFailed, the exit code, and the standard error', async () => {
    const error = failure(await exec(output(['sh', '-c', 'echo broken >&2; exit 4'])));
    expect(error).toMatchObject({ _tag: 'CommandFailed', exitCode: 4 });
    expect((error as Error).message).toContain('broken');
  });

  test('fails with CommandFailed when the binary does not exist', async () => {
    const error = failure(await exec(output(['qafiyah-no-such-binary'])));
    expect(error).toMatchObject({ _tag: 'CommandFailed', exitCode: -1 });
  });

  test('sends stdin to the command', async () => {
    const exit = await exec(output(['cat'], { stdin: 'piped' }));
    expect(exit).toEqual(Exit.succeed('piped'));
  });
});

describe('capture', () => {
  test('returns a non-zero exit code without failing', async () => {
    const exit = await exec(capture(['sh', '-c', 'echo out; echo err >&2; exit 2']));
    expect(exit).toEqual(Exit.succeed({ exitCode: 2, stdout: 'out\n', stderr: 'err\n' }));
  });
});

describe('run', () => {
  test('fails with CommandFailed on a non-zero exit code', async () => {
    const error = failure(await exec(run(['sh', '-c', 'exit 3'])));
    expect(error).toMatchObject({ _tag: 'CommandFailed', exitCode: 3 });
  });

  test('passes the environment to the command', async () => {
    const exit = await exec(
      output(['sh', '-c', 'printf "$QAFIYAH_TEST"'], { env: { QAFIYAH_TEST: 'set' } })
    );
    expect(exit).toEqual(Exit.succeed('set'));
  });
});

describe('requireTool', () => {
  test('fails with ToolMissing and the install hint', async () => {
    const error = failure(await exec(requireTool('qafiyah-no-such-tool', 'brew install it')));
    expect(error).toMatchObject({
      _tag: 'ToolMissing',
      message: 'qafiyah-no-such-tool is not installed (brew install it)',
    });
  });
});

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('interruption', () => {
  test('stops the children a captured command started, not only the command itself', async () => {
    const pidFile = `${import.meta.dir}/.interrupt-${crypto.randomUUID()}`;
    const program = capture(['sh', '-c', `sleep 300 & echo $! > ${pidFile}; wait`]).pipe(
      Effect.timeout('1 second')
    );
    await exec(program);
    const child = Number((await Bun.file(pidFile).text()).trim());
    await Bun.file(pidFile).delete();
    const deadline = Date.now() + 5000;
    while (alive(child) && Date.now() < deadline) await Bun.sleep(20);
    expect(alive(child)).toBe(false);
  });
});
