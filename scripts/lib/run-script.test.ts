import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';

const runFixture = (body: string) => {
  const path = join(import.meta.dir, `.run-script-fixture-${crypto.randomUUID()}.ts`);
  return { path, body };
};

const execute = async (body: string) => {
  const fixture = runFixture(body);
  await Bun.write(fixture.path, body);
  const child = Bun.spawnSync(['bun', fixture.path], { stdout: 'pipe', stderr: 'pipe' });
  await Bun.file(fixture.path).delete();
  return { code: child.exitCode, stdout: child.stdout.toString(), stderr: child.stderr.toString() };
};

const header = `import { Console, Effect } from 'effect';
import { CheckFailed } from './errors';
import { runScript } from './run-script';
`;

describe('runScript', () => {
  test('exits 0 when the Effect succeeds', async () => {
    const result = await execute(`${header}runScript(Console.log('done'));`);
    expect(result).toMatchObject({ code: 0, stdout: 'done\n' });
  });

  test('prints only the message of a typed error and exits 1', async () => {
    const result = await execute(
      `${header}runScript(Effect.fail(new CheckFailed({ message: 'two violations' })));`
    );
    expect(result).toEqual({ code: 1, stdout: '', stderr: 'two violations\n' });
  });

  test('prints the whole cause of a defect and exits 1', async () => {
    const result = await execute(`${header}runScript(Effect.die(new Error('bug')));`);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('bug');
  });
});
