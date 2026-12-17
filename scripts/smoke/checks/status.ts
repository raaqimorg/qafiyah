import { Result } from 'effect';

import type { Check } from '../types';

export const isStatus = (wanted: number): Check => ({
  name: `status ${wanted}`,
  run: (_body, res) =>
    res.status === wanted
      ? Result.succeed(undefined)
      : Result.fail(`expected ${wanted}, got ${res.status}`),
});

export const isHealthy: Check = {
  name: 'non-5xx',
  run: (_body, res) =>
    res.status < 500 ? Result.succeed(undefined) : Result.fail(`got ${res.status}`),
};

export const isNoStore: Check = {
  name: 'cache-control no-store',
  run: (_body, res) => {
    const value = res.headers.get('cache-control') ?? '';
    return value.includes('no-store')
      ? Result.succeed(undefined)
      : Result.fail(`cache-control "${value}" is not no-store`);
  },
};
