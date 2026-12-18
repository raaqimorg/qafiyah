import { Effect } from 'effect';

import { output } from './command';

export const runCargoBin = (bin: string) =>
  output(['cargo', 'run', '--quiet', '-p', 'qafiyah-api', '--bin', bin]).pipe(
    Effect.map((stdout) => `${stdout.trim()}\n`)
  );
