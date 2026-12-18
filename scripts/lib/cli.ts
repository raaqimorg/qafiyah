import { Flag } from 'effect/cli';

export const checkFlag = Flag.Boolean('check').pipe(
  Flag.withDescription('Fail if the generated file is out of date, instead of writing it'),
  Flag.withDefault(false)
);
