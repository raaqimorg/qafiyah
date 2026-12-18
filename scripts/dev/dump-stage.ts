import { Effect, FileSystem } from 'effect';

export const SAMPLE_DUMP = '0000_default';

const DUMP_FOLDER_NAME = /^\d{4}_\d{2}_\d{2}_\d{4}$/;

export type DumpChoice =
  | { readonly kind: 'sample' }
  | { readonly kind: 'full'; readonly folder: string }
  | { readonly kind: 'invalid'; readonly reason: string };

export function dumpChoice(folder: string | undefined): DumpChoice {
  if (folder === undefined || folder === SAMPLE_DUMP) return { kind: 'sample' };
  if (!DUMP_FOLDER_NAME.test(folder)) {
    return { kind: 'invalid', reason: `${folder} is not a dump folder name (NNNN_DD_MM_YYYY)` };
  }
  return { kind: 'full', folder };
}

export const holdsDump = (dir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const names = yield* fs.readDirectory(dir);
    return names.some((name) => name.endsWith('.dump') || name.includes('.dump.part-'));
  }).pipe(Effect.orElseSucceed(() => false));
