import { Result } from 'effect';

import type { Check } from '../types';

export const headerIncludes = (name: string, needle: string): Check => ({
  name: `${name} includes ${needle}`,
  run: (_body, res) => {
    const value = res.headers.get(name) ?? '';
    return value.includes(needle)
      ? Result.succeed(undefined)
      : Result.fail(`${name} "${value}" does not include "${needle}"`);
  },
});

export const headerPresent = (name: string): Check => ({
  name: `${name} present`,
  run: (_body, res) =>
    res.headers.get(name) === null ? Result.fail(`${name} is missing`) : Result.succeed(undefined),
});

export const headerAbsent = (name: string): Check => ({
  name: `${name} absent`,
  run: (_body, res) =>
    res.headers.get(name) === null ? Result.succeed(undefined) : Result.fail(`${name} is present`),
});

export const redirectsToPath = (path: string): Check => ({
  name: `Location path is ${path}`,
  run: (_body, res) => {
    const location = res.headers.get('location');
    if (location === null) return Result.fail('Location is missing');
    const target = new URL(location, 'http://smoke.invalid');
    const actual = `${target.pathname}${target.search}`;
    return actual === path
      ? Result.succeed(undefined)
      : Result.fail(`Location is "${actual}", expected "${path}"`);
  },
});
