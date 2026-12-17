import { Effect, FileSystem } from 'effect';

import { output } from './command';
import { ROOT } from './root';

const listFiles = (options: readonly string[]) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const listed = yield* output(['git', 'ls-files', '-z', ...options]);
    const paths = listed.split('\0').filter((path) => path !== '');
    return yield* Effect.filter(paths, (path) =>
      fs.exists(`${ROOT}/${path}`).pipe(Effect.orElseSucceed(() => false))
    );
  });

export const listTrackedFiles = listFiles([]);

export const listUnignoredFiles = listFiles(['--cached', '--others', '--exclude-standard']);
