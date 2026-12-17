#!/usr/bin/env bun

import { Console, Effect } from 'effect';

import { CheckFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

import { checkPrerequisites } from './doctor-env';
import { formatReport, hasFailure } from './doctor-report';

const supportsColor = process.stdout.isTTY && process.env['NO_COLOR'] === undefined;
const ESC = String.fromCodePoint(27);
const paint = (code: number) => (text: string) =>
  supportsColor ? `${ESC}[${code}m${text}${ESC}[0m` : text;
const STYLE = {
  green: paint(32),
  red: paint(31),
  yellow: paint(33),
  dim: paint(2),
  bold: paint(1),
};

runScript(
  Effect.gen(function* () {
    const outcomes = yield* checkPrerequisites(['run', 'commit', 'optional']);
    yield* Console.log(formatReport(outcomes, STYLE));
    if (hasFailure(outcomes)) {
      return yield* new CheckFailed({
        message: `\n${STYLE.red('✗')} fix the items marked ✗, then run bun run doctor again`,
      });
    }
    yield* Console.log(`\n${STYLE.green('✓')} ready for bun run dev`);
  })
);
