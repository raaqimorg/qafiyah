import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Cause, Console, Effect, Layer, Runtime } from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';

export type ScriptServices = BunServices.BunServices | HttpClient.HttpClient;

const ScriptLayer = Layer.mergeAll(
  BunServices.layer,
  FetchHttpClient.layer,
  Layer.succeed(HttpClient.TracerPropagationEnabled, false)
);

export const runScript = <E extends Error>(
  program: Effect.Effect<unknown, E, ScriptServices>
): void => {
  program.pipe(
    Effect.tapCause((cause) => {
      if (Cause.hasInterruptsOnly(cause)) return Effect.void;
      const error = Cause.findErrorOption(cause);
      if (error._tag === 'None') return Console.error(Cause.pretty(cause));
      return Runtime.getErrorReported(error.value)
        ? Console.error(error.value.message)
        : Effect.void;
    }),
    Effect.provide(ScriptLayer),
    BunRuntime.runMain({ disableErrorReporting: true })
  );
};
