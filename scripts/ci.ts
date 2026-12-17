#!/usr/bin/env bun

import { Clock, Console, Effect, Option, Result, Runtime, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';

import { selectPhases, type Phase, type Task } from './ci/phases';
import { capture } from './lib/command';
import { CommandFailed, UsageError } from './lib/errors';
import { runScript } from './lib/run-script';

const supportsColor = process.stdout.isTTY && process.env['NO_COLOR'] === undefined;
const ESC = String.fromCodePoint(27);
const paint = (code: number) => (text: string) =>
  supportsColor ? `${ESC}[${code}m${text}${ESC}[0m` : text;
const dim = paint(2);
const bold = paint(1);
const green = paint(32);
const red = paint(31);
const yellow = paint(33);

const STATIC: Task[] = [
  { name: 'lint', cmd: ['bun', 'run', 'lint:check'] },
  { name: 'format', cmd: ['bun', 'run', 'format:check'] },
  { name: 'shellcheck', cmd: ['bun', 'run', 'check:shell'] },
  { name: 'actionlint', cmd: ['bun', 'run', 'check:workflows'] },
  { name: 'hadolint', cmd: ['bun', 'run', 'check:dockerfiles'] },
  { name: 'sql', cmd: ['bun', 'run', 'check:sql'] },
];

const CHECKS: Task[] = [
  { name: 'types', cmd: ['bun', 'run', 'types'] },
  { name: 'types-scripts', cmd: ['bun', 'run', 'types:scripts'] },
  { name: 'knip', cmd: ['bun', 'run', 'knip'] },
  { name: 'boundaries', cmd: ['bun', 'run', 'check:boundaries'] },
  { name: 'naming', cmd: ['bun', 'run', 'check:naming'] },
  { name: 'effect', cmd: ['bun', 'run', 'check:effect'] },
  { name: 'no-parent-imports', cmd: ['bun', 'run', 'check:no-parent-imports'] },
  { name: 'constants', cmd: ['bun', 'run', 'check:constants'] },
  { name: 'secrets', cmd: ['bun', 'run', 'secrets:check'] },
  { name: 'syncpack', cmd: ['bun', 'run', 'check:syncpack'] },
  { name: 'rust-toolchain', cmd: ['bun', 'run', 'check:rust-toolchain'] },
  { name: 'depcruise', cmd: ['bun', 'run', 'depcruise'] },
  { name: 'audit', cmd: ['bun', 'audit'], advisory: true },
];

const UNIT: Task[] = [
  { name: 'test', cmd: ['bun', 'run', 'test'] },
  { name: 'test-scripts', cmd: ['bun', 'run', 'test:scripts'] },
  { name: 'rust-fmt', cmd: ['bun', 'run', 'rust:fmt'] },
  { name: 'rust-lint', cmd: ['bun', 'run', 'rust:lint'] },
  { name: 'rust-test', cmd: ['bun', 'run', 'rust:test'] },
];

const CONTRACT: Task[] = [
  { name: 'openapi', cmd: ['bun', 'run', 'openapi:check'] },
  { name: 'openapi-types', cmd: ['bun', 'run', 'openapi:types:check'] },
  { name: 'well-known', cmd: ['bun', 'run', 'well-known:generate:check'] },
];

const PHASES: readonly Phase[] = [
  { name: 'static', tasks: STATIC, kind: 'parallel' },
  { name: 'checks', tasks: CHECKS, kind: 'parallel' },
  { name: 'unit', tasks: UNIT, kind: 'parallel' },
  { name: 'contract', tasks: CONTRACT, kind: 'parallel' },
  {
    name: 'db',
    tasks: [{ name: 'db', cmd: ['bun', 'run', 'rust:test:db'] }],
    kind: 'docker',
  },
  {
    name: 'dev',
    tasks: [{ name: 'dev', cmd: ['bun', 'run', 'smoke:dev'] }],
    kind: 'docker',
  },
  {
    name: 'stack',
    tasks: [{ name: 'stack', cmd: ['bun', 'run', 'smoke:stack'] }],
    kind: 'docker',
  },
];

const formatMs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

const TURBO_PREFIXES = [
  'Attention:',
  'Turborepo',
  '•',
  'Follow @turborepo',
  'codemod@latest',
  'Tasks:',
  'Cached:',
  'Time:',
  'cache bypass',
  'cache miss',
  'cache hit',
  '$ ',
];

function isTurboBoilerplate(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed === '') return true;
  if (/^─+$/.test(trimmed)) return true;
  return TURBO_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

const ASTRO_NOISE = [
  '[vite] connected.',
  '[types] Generated',
  'Enabling sessions with filesystem storage',
  'watching for file changes',
];

function isAstroBoilerplate(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed === '') return true;
  if (trimmed.startsWith('┃') || trimmed.startsWith('┏') || trimmed.startsWith('┗')) return true;
  if (/^astro\s+v[\d.]+ ready in/.test(trimmed)) return true;
  return ASTRO_NOISE.some((noise) => trimmed.includes(noise));
}

const ANSI_PATTERN = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
const stripAnsi = (text: string): string => text.replaceAll(ANSI_PATTERN, '');

function isBunCliBoilerplate(line: string): boolean {
  const trimmed = stripAnsi(line).trim();
  if (/^bun \S+ v[\d.]+ \([0-9a-f]+\)$/.test(trimmed)) return true;
  return /^\[\d+(\.\d+)?ms\] "[^"]*"$/.test(trimmed);
}

const TASK_PREFIX = /^@[\w.-]+\/([\w.-]+):[\w-]+:\s?/;

function cleanTaskOutput(output: string): string {
  return output
    .split('\n')
    .filter((line) => !isTurboBoilerplate(line) && !isBunCliBoilerplate(line))
    .flatMap((line) => {
      const match = TASK_PREFIX.exec(line);
      if (match === null) return [line];
      const pkg = match[1] ?? '';
      const content = line.slice(match[0].length);
      if (
        isTurboBoilerplate(content) ||
        isAstroBoilerplate(content) ||
        isBunCliBoilerplate(content)
      ) {
        return [];
      }
      return [`${dim(pkg)} │ ${content}`];
    })
    .join('\n')
    .trim();
}

type TaskResult = {
  readonly name: string;
  readonly code: number;
  readonly output: string;
  readonly ms: number;
};

class TaskFailed extends Schema.TaggedError<TaskFailed>()('TaskFailed', {
  message: Schema.String,
  exitCode: Schema.Number,
}) {
  override readonly [Runtime.errorExitCode] = this.exitCode;
}

const failTask = (result: TaskResult) =>
  new TaskFailed({
    message: [
      `\n${red('✗')} ${result.name} failed ${dim(`(${formatMs(result.ms)})`)}`,
      ...(result.output === '' ? [] : [result.output]),
    ].join('\n'),
    exitCode: result.code === 0 ? 1 : result.code,
  });

const write = (text: string) => Effect.sync(() => process.stdout.write(text));

const ensureDockerRunning = Effect.gen(function* () {
  yield* write(`${bold('▶')} docker... `);
  const code = yield* capture(['docker', 'info']).pipe(
    Effect.map((result) => result.exitCode),
    Effect.orElseSucceed(() => 1)
  );
  if (code === 0) return yield* Console.log(green('✓'));
  yield* Console.log(red('✗'));
  return yield* new CommandFailed({
    message: red('docker is not running, start Docker (OrbStack/Docker Desktop) and retry'),
    command: 'docker info',
    exitCode: 1,
  });
});

const timeTask = Effect.fn('timeTask')(function* (task: Task) {
  const start = yield* Clock.currentTimeMillis;
  const result = yield* capture(task.cmd);
  const end = yield* Clock.currentTimeMillis;
  return {
    name: task.name,
    code: result.exitCode,
    output: cleanTaskOutput(
      [result.stdout, result.stderr].filter((text) => text !== '').join('\n')
    ),
    ms: end - start,
  } satisfies TaskResult;
});

const runSequential = (tasks: readonly Task[]) =>
  Effect.forEach(
    tasks,
    (task) =>
      Effect.gen(function* () {
        yield* write(`${bold('▶')} ${task.name}... `);
        const result = yield* timeTask(task);
        if (result.code !== 0) return yield* failTask(result);
        yield* Console.log(`${green('✓')} ${dim(`(${formatMs(result.ms)})`)}`);
      }),
    { discard: true }
  );

const runParallel = (tasks: readonly Task[], limit: number) =>
  Effect.forEach(
    tasks,
    (task) =>
      Effect.gen(function* () {
        const result = yield* timeTask(task);
        if (result.code !== 0 && task.advisory === true) {
          yield* Console.log(
            `${yellow('⚠')} ${result.name} ${dim(`(${formatMs(result.ms)}, non-blocking)`)}`
          );
          return Option.some(result);
        }
        if (result.code !== 0) return yield* failTask(result);
        yield* Console.log(`${green('✓')} ${result.name} ${dim(`(${formatMs(result.ms)})`)}`);
        return Option.none<TaskResult>();
      }),
    { concurrency: limit }
  ).pipe(Effect.map((results) => results.flatMap((result) => Option.toArray(result))));

const runPhase = (phase: Phase, concurrency: Option.Option<number>) =>
  Effect.gen(function* () {
    const label = { parallel: 'parallel', docker: 'docker (sequential)' }[phase.kind];
    yield* Console.log(dim(`\n── ${phase.name} (${label}) ──`));
    if (phase.kind === 'docker') {
      yield* runSequential(phase.tasks);
      return [];
    }
    return yield* runParallel(
      phase.tasks,
      Option.getOrElse(concurrency, () => phase.tasks.length)
    );
  });

const ci = Command.make(
  'ci',
  {
    noDocker: Flag.Boolean('no-docker').pipe(
      Flag.withDescription('Skip the Docker phases'),
      Flag.withDefault(false)
    ),
    dockerOnly: Flag.Boolean('docker-only').pipe(
      Flag.withDescription('Run only the Docker phases'),
      Flag.withDefault(false)
    ),
    phase: Flag.Literals(
      'phase',
      PHASES.map((phase) => phase.name)
    ).pipe(Flag.withDescription('Run one phase'), Flag.optional),
    concurrency: Flag.Int('concurrency').pipe(
      Flag.withSchema(Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0)))),
      Flag.withDescription('How many tasks of a parallel phase run at once'),
      Flag.optional
    ),
  },
  Effect.fn(function* ({ noDocker, dockerOnly, phase, concurrency }) {
    const totalStart = yield* Clock.currentTimeMillis;
    const selection = selectPhases(PHASES, {
      ...(Option.isSome(phase) ? { phase: phase.value } : {}),
      noDocker,
      dockerOnly,
    });
    if (Result.isFailure(selection)) {
      return yield* new UsageError({ message: selection.failure });
    }
    const phases = selection.success;
    if (phases.some((selected) => selected.kind === 'docker')) {
      yield* Console.log(dim('── preflight ──'));
      yield* ensureDockerRunning;
    }
    const warnings = (yield* Effect.forEach(phases, (selected) =>
      runPhase(selected, concurrency)
    )).flat();
    yield* Effect.forEach(warnings, (warning) =>
      Console.log(
        [
          `\n${yellow(`── ${warning.name} (advisory, did not fail ci) ──`)}`,
          ...(warning.output === '' ? [] : [warning.output]),
        ].join('\n')
      )
    );
    const warningSuffix = warnings.length > 0 ? `, ${warnings.length} advisory warning(s)` : '';
    const skipped = noDocker ? ', docker tasks skipped' : '';
    const only = dockerOnly ? ', docker tasks only' : '';
    const elapsed = (yield* Clock.currentTimeMillis) - totalStart;
    yield* Console.log(
      `\n${green('✓')} ci passed ${dim(`(${formatMs(elapsed)}${warningSuffix}${skipped}${only})`)}`
    );
  })
);

runScript(Command.run(ci, { version: '1' }));
