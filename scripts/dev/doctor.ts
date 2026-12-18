#!/usr/bin/env bun

import { Console, Effect } from 'effect';

import { CheckFailed } from '../lib/errors';
import { bold, dim, green, red, yellow } from '../lib/paint';
import { runScript } from '../lib/run-script';

import { checkPrerequisites } from './doctor-env';
import { formatReport, hasFailure } from './doctor-report';

const STYLE = { green, red, yellow, dim, bold };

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
