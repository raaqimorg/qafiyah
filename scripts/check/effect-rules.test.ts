import { describe, expect, test } from 'bun:test';

import { findViolations } from './effect-rules';

const SHEBANG = '#!/usr/bin/env bun\n';
const rules = (path: string, text: string) =>
  findViolations(path, text).map((v) => v.rule.split(':')[0]);

describe('findViolations', () => {
  test('accepts a module that only declares Effect code', () => {
    expect(
      rules(
        'scripts/a.ts',
        "import { Effect } from 'effect';\nexport const a = Effect.succeed(1);\n"
      )
    ).toEqual([]);
  });

  test('accepts an entry point that calls runScript once', () => {
    expect(
      rules(
        'scripts/a.ts',
        `${SHEBANG}import { runScript } from './lib/run-script';\nrunScript(program);\n`
      )
    ).toEqual([]);
  });

  test.each([
    ['throw new Error("x");', 'throw'],
    ['try { a(); } catch {}', 'try'],
    ['export async function a() { await b(); }', 'await'],
    ['export const p = new Promise(() => {});', 'new Promise'],
    ['export const a = () => process.exit(1);', 'process.exit'],
    ['export const a = () => Bun.spawnSync(["ls"]);', 'Bun.spawnSync'],
    ['export const a = () => Bun.file("x");', 'Bun.file'],
    ['export const a = () => JSON.parse("{}");', 'JSON.parse'],
    ['export const a = () => fetch("https://example.com");', 'fetch'],
    ['export const a = () => console.log("x");', 'console'],
    ['export const a = () => b().then(c);', '.then'],
    ["import { ok } from 'neverthrow';", 'import neverthrow'],
    ["import { readFileSync } from 'node:fs';", 'import node'],
  ])('rejects %s', (code, expected) => {
    expect(rules('scripts/a.ts', code)).toContain(expected);
  });

  test('rejects an entry point without runScript', () => {
    expect(rules('scripts/a.ts', `${SHEBANG}export const a = 1;\n`)).toContain('entry point');
  });

  test('rejects runScript in a module without the shebang', () => {
    expect(rules('scripts/a.ts', 'runScript(program);\n')).toContain(
      'runScript in a module without the #!/usr/bin/env bun line'
    );
  });

  test('rejects a top-level statement outside runScript', () => {
    expect(rules('scripts/a.ts', `${SHEBANG}main();\nrunScript(program);\n`)).toContain(
      'top-level statement'
    );
  });

  test('lets a test restore state in a finally block, but not catch an error', () => {
    expect(rules('scripts/a.test.ts', 'try { a(); } finally { b(); }\n')).toEqual([]);
    expect(rules('scripts/a.test.ts', 'try { a(); } catch { b(); }\n')).toEqual(['try']);
  });

  test('lets a test use async, await, and files, but not throw', () => {
    const text = "test('a', async () => { await Bun.write('x', ''); });\nthrow new Error('x');\n";
    expect(rules('scripts/a.test.ts', text)).toEqual(['throw']);
  });
});
