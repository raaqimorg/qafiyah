import { Schema } from 'effect';

import { foldArabicLetters, type RelevanceCase } from './relevance-score';

export const PoetRow = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  nickname: Schema.NullOr(Schema.String),
  poemCount: Schema.Number,
  sortKey: Schema.String,
});
export type PoetRow = typeof PoetRow.Type;

const MINOR_POET_MAX_POEM_COUNT = 30;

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
  const ordered = [...poets].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const names = counted(ordered.map((poet) => foldArabicLetters(poet.name)));
  const nicknames = counted(
    ordered.flatMap((poet) => (poet.nickname === null ? [] : [foldArabicLetters(poet.nickname)]))
  );
  const nameCases = ordered
    .filter((poet) => {
      const folded = foldArabicLetters(poet.name);
      return (
        poet.poemCount < MINOR_POET_MAX_POEM_COUNT &&
        folded.split(' ').length >= 2 &&
        names.get(folded) === 1
      );
    })
    .slice(0, nameCount)
    .map((poet) => ({
      id: `name-${poet.slug}`,
      group: 'poet-whole-name',
      query: poet.name,
      expectedPoetSlug: poet.slug,
    }));
  const nicknameCases = ordered
    .filter((poet) => {
      if (poet.nickname === null) return false;
      const folded = foldArabicLetters(poet.nickname);
      return (
        folded !== '' &&
        folded !== foldArabicLetters(poet.name) &&
        nicknames.get(folded) === 1 &&
        !names.has(folded)
      );
    })
    .slice(0, nicknameCount)
    .map((poet) => ({
      id: `nick-${poet.slug}`,
      group: 'poet-nickname',
      query: poet.nickname ?? '',
      expectedPoetSlug: poet.slug,
    }));
  return { names: nameCases, nicknames: nicknameCases };
}
