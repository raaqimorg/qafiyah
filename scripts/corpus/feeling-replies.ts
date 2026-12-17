import { Result } from 'effect';

import { parseJsonObject } from '../lib/json';

export type Tag = readonly [slug: string, strength: number];

const MAX_FEELINGS = 3;
const RATINGS: ReadonlySet<string> = new Set(['1', '2', '3']);

const numberedAnswers = (content: string) =>
  Result.mapError(parseJsonObject(content), () => 'the reply is not a JSON object');

function asTag(value: unknown, slugs: ReadonlySet<string>): Tag | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const slug: unknown = value[0];
  const rating: unknown = value[1];
  if (typeof slug !== 'string' || !slugs.has(slug)) return undefined;
  if (typeof rating !== 'number' && typeof rating !== 'string') return undefined;
  return RATINGS.has(String(rating)) ? [slug, Number(rating)] : undefined;
}

export function parseClassifyReply(
  content: string,
  count: number,
  slugs: ReadonlySet<string>
): Result.Result<Tag[][], string> {
  return Result.gen(function* () {
    const answers = yield* numberedAnswers(content);
    const tags: Tag[][] = [];
    for (let index = 0; index < count; index += 1) {
      const listed = answers[String(index + 1)];
      if (!Array.isArray(listed)) {
        return yield* Result.fail(`no list of feelings for verse ${index + 1}`);
      }
      tags.push(
        listed
          .map((value: unknown) => asTag(value, slugs))
          .filter((tag) => tag !== undefined)
          .slice(0, MAX_FEELINGS)
      );
    }
    return tags;
  });
}

export function parseVerifyReply(content: string, count: number): Result.Result<boolean[], string> {
  return Result.gen(function* () {
    const answers = yield* numberedAnswers(content);
    const verdicts: boolean[] = [];
    for (let index = 0; index < count; index += 1) {
      const answer = answers[String(index + 1)];
      if (answer !== 'yes' && answer !== 'no') {
        return yield* Result.fail(`no yes or no for item ${index + 1}`);
      }
      verdicts.push(answer === 'yes');
    }
    return verdicts;
  });
}

export function keptTags(tags: readonly Tag[], confirmed: (slug: string) => boolean): Tag[] {
  return tags.filter(([slug, strength]) => strength === 3 || (strength === 2 && confirmed(slug)));
}
