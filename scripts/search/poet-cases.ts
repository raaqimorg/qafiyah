#!/usr/bin/env bun

import { foldArabic, type RelevanceCase } from './relevance-score';

export type PoetRow = {
  readonly slug: string;
  readonly name: string;
  readonly nickname: string | null;
  readonly poems: number;
  readonly order: string;
};

const MINOR_POET_POEMS = 30;
const NAME_CASES = 300;
const NICKNAME_CASES = 40;
const OUTPUT_PATH = `${import.meta.dir}/poet-cases.json`;

function counted(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export function poetCases(
  poets: readonly PoetRow[],
  nameCount: number,
  nicknameCount: number
): { readonly names: RelevanceCase[]; readonly nicknames: RelevanceCase[] } {
  const ordered = [...poets].sort((a, b) => a.order.localeCompare(b.order));
  const names = counted(ordered.map((poet) => foldArabic(poet.name)));
  const nicknames = counted(
    ordered.flatMap((poet) => (poet.nickname === null ? [] : [foldArabic(poet.nickname)]))
  );
  const nameCases = ordered
    .filter((poet) => {
      const folded = foldArabic(poet.name);
      return (
        poet.poems < MINOR_POET_POEMS && folded.split(' ').length >= 2 && names.get(folded) === 1
      );
    })
    .slice(0, nameCount)
    .map((poet) => ({
      id: `name-${poet.slug}`,
      group: 'poet-whole-name',
      q: poet.name,
      poet: poet.slug,
    }));
  const nicknameCases = ordered
    .filter((poet) => {
      if (poet.nickname === null) return false;
      const folded = foldArabic(poet.nickname);
      return (
        folded !== '' &&
        folded !== foldArabic(poet.name) &&
        nicknames.get(folded) === 1 &&
        !names.has(folded)
      );
    })
    .slice(0, nicknameCount)
    .map((poet) => ({
      id: `nick-${poet.slug}`,
      group: 'poet-nickname',
      q: poet.nickname ?? '',
      poet: poet.slug,
    }));
  return { names: nameCases, nicknames: nicknameCases };
}

const POETS_SQL = `
select coalesce(json_agg(row), '[]') from (
  select p.slug, p.name, p.nickname, coalesce(s.poems_count, 0) as poems, md5(p.slug) as "order"
  from poets p left join poet_stats s on s.id = p.id
  where not p.is_hidden
) row`;

async function readPoets(): Promise<PoetRow[]> {
  const proc = Bun.spawn(
    [
      './scripts/dev/compose.sh',
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$0"',
      POETS_SQL,
    ],
    { cwd: `${import.meta.dir}/../..`, stdout: 'pipe', stderr: 'inherit' }
  );
  const output = await new Response(proc.stdout).text();
  if ((await proc.exited) !== 0) throw new Error('reading the poets from the dev database failed');
  return JSON.parse(output) as PoetRow[];
}

if (import.meta.main) {
  const { names, nicknames } = poetCases(await readPoets(), NAME_CASES, NICKNAME_CASES);
  if (names.length < NAME_CASES || nicknames.length < NICKNAME_CASES) {
    throw new Error(`only ${names.length} names and ${nicknames.length} nicknames qualify`);
  }
  await Bun.write(OUTPUT_PATH, `${JSON.stringify([...names, ...nicknames], null, 2)}\n`);
  console.log(`${names.length} names and ${nicknames.length} nicknames written`);
}
