import { describe, expect, test } from 'bun:test';

import { Result } from 'effect';

import { positionalSurface, resolveSurface } from './surfaces';

const nameOf = (args: readonly string[], env?: string) => {
  const resolved = resolveSurface(args, env);
  return Result.isSuccess(resolved) ? resolved.success.name : resolved.failure;
};

describe('resolveSurface', () => {
  test('defaults to dev', () => {
    expect(nameOf([])).toBe('dev');
  });

  test('takes the first positional argument', () => {
    expect(nameOf(['stack'])).toBe('stack');
  });

  test('does not read the value of --suite as the surface', () => {
    expect(positionalSurface(['--suite', 'search'])).toBeUndefined();
    expect(nameOf(['--suite', 'search'])).toBe('dev');
    expect(nameOf(['--suite', 'search', 'prod'])).toBe('prod');
  });

  test('falls back to SMOKE_SURFACE', () => {
    expect(nameOf([], 'prod')).toBe('prod');
  });

  test('rejects an unknown surface', () => {
    expect(nameOf(['staging'])).toBe(
      'Unknown smoke surface "staging", expected "dev", "stack", or "prod".'
    );
  });
});
