import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Duration, Effect, FileSystem, Option, Schema } from 'effect';
import { ChildProcessSpawner } from 'effect/process';

import { capture } from '../lib/command';
import { ROOT } from '../lib/root';

import { type CheckOutcome, type DoctorEnv, runChecks } from './doctor-checks';

const PROBE_TIMEOUT_MS = 10_000;

const PackageJson = Schema.Struct({
  engines: Schema.optionalKey(Schema.Struct({ bun: Schema.optionalKey(Schema.String) })),
});

const RustToolchain = Schema.Struct({
  toolchain: Schema.optionalKey(Schema.Struct({ channel: Schema.optionalKey(Schema.String) })),
});

const TIMED_OUT = { code: 124, output: `no answer within ${PROBE_TIMEOUT_MS}ms` };

const probeWith =
  (spawner: ChildProcessSpawner.ChildProcessSpawner['Service']) => (command: readonly string[]) => {
    const [name] = command;
    if (name === undefined || Bun.which(name) === null) return Effect.succeed(undefined);
    return capture(command, { cwd: tmpdir() }).pipe(
      Effect.map((result) => ({
        code: result.exitCode,
        output: `${result.stdout}${result.stderr}`,
      })),
      Effect.timeoutOrElse({
        duration: Duration.millis(PROBE_TIMEOUT_MS),
        orElse: () => Effect.succeed(TIMED_OUT),
      }),
      Effect.orElseSucceed(() => undefined),
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
    );
  };

const readToolchainChannel = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = join(ROOT, 'rust-toolchain.toml');
  if (!(yield* fs.exists(path))) return undefined;
  const text = yield* fs.readFileString(path);
  const parsed = yield* Effect.try(() => Bun.TOML.parse(text));
  const toolchain = yield* Schema.decodeUnknownEffect(RustToolchain)(parsed);
  return toolchain.toolchain?.channel;
});

const readEnv = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const packageText = yield* fs.readFileString(join(ROOT, 'package.json'));
  const packageJson = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(PackageJson))(
    packageText
  );
  const rustChannel = yield* readToolchainChannel.pipe(
    Effect.option,
    Effect.map(Option.getOrUndefined)
  );
  const env: DoctorEnv = {
    platform: process.platform,
    bunVersion: Bun.version,
    bunMinimum: packageJson.engines?.bun,
    rustChannel,
    hasNodeModules: yield* fs.exists(join(ROOT, 'node_modules')),
    which: (name) => Bun.which(name) !== null,
    probe: probeWith(spawner),
  };
  return env;
});

export const checkPrerequisites = (groups: readonly CheckOutcome['group'][]) =>
  readEnv.pipe(Effect.flatMap((env) => runChecks(env, groups)));
