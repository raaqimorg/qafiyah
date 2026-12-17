import { Result } from 'effect';

export const LATENCY_DISABLED = (process.env['SMOKE_LATENCY'] ?? '') === 'off';

export function latencyCheck(elapsedMs: number, budgetMs: number): Result.Result<void, string> {
  if (LATENCY_DISABLED) return Result.succeed(undefined);
  return elapsedMs <= budgetMs
    ? Result.succeed(undefined)
    : Result.fail(`took ${elapsedMs}ms, budget ${budgetMs}ms`);
}
