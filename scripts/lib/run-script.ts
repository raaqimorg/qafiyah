import { BunRuntime, BunServices } from '@effect/platform-bun';
import { Cause, Console, Effect, Runtime } from 'effect';

export const runScript = <E extends Error>(
  program: Effect.Effect<unknown, E, BunServices.BunServices>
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
    Effect.provide(BunServices.layer),
    BunRuntime.runMain({ disableErrorReporting: true })
  );
};
