import { Result } from 'effect';

import { parseModelReply } from '../lib/json';

export type SourceBiography = {
  readonly slug: string;
  readonly name: string;
  readonly englishName: string;
  readonly englishNickname: string;
  readonly era: string;
  readonly biography: string;
};

export type BiographyReply =
  | { readonly ok: true; readonly biography: string }
  | { readonly ok: false; readonly problems: readonly string[] };

const SOURCES_HEADING = 'مصادر الدراسة';
const MIN_LENGTH_RATIO = 0.5;
const MAX_LENGTH_RATIO = 3;
const TRANSLATOR_NOTE =
  /\bWait, (?:I\b|the (?:Arabic|bio)|wait)|\bwait, the Arabic|\bHmm\b|\bLet me (?:correct|restate|rewrite|re-?translate|fix|write that|translate)|\bCorrect(?:ed)? version\b|\bCorrecting:|\bI must (?:keep|follow|translate|avoid)\b|\bI should render\b|\bthe Arabic (?:gives|says|reads)\b|\bin the Arabic(?= text\b| biography\b| source\b| as\b| is\b| and is\b|[.)])|\bspelled \S+ in the Arabic\b|\bthe bio\b|\bI transliterate\b|\bI render\b|\bin ASCII\b|\bI will keep that\b|\bHere is the (?:full )?translation\b|\bthe translation above\b|\? No[.,]|\bNote: the\b|\bActually the English name\b|\bthe catalog knows\b|\bEnglish name given\b|\brendered here as\b|\bthe English form\b|\bthe instructions\b|\bwhich I give\b|\bappears in the source as\b/;

export function biographyWithoutSources(biography: string): string {
  return (biography.split(SOURCES_HEADING)[0] ?? '').trim();
}

export function biographyMessage(source: SourceBiography): string {
  return JSON.stringify({
    name: source.name,
    english_name: source.englishName,
    english_nickname: source.englishNickname,
    era: source.era,
    biography: source.biography,
  });
}

function plainText(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036F\u02BB-\u02BF]/g, '')
    .replaceAll('\u2026', '...')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function parseBiography(source: SourceBiography, text: string): BiographyReply {
  const biography = plainText(text.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, ''));
  const problems: string[] = [];
  if (biography === '') problems.push('the biography is empty');
  if (/[\u0600-\u06FF]/.test(biography)) problems.push('the biography has Arabic script');
  else if (/[^\u0020-\u007E‘’“”]/.test(biography))
    problems.push('the biography has a non-ASCII character');
  if (/[\u2013\u2014]/.test(biography)) problems.push('the biography has a dash');
  if (TRANSLATOR_NOTE.test(biography))
    problems.push('the biography talks about its own translation');
  const ratio = biography.length / source.biography.length;
  if (biography !== '' && (ratio < MIN_LENGTH_RATIO || ratio > MAX_LENGTH_RATIO))
    problems.push(`the biography is ${ratio.toFixed(2)} times the length of the Arabic`);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, biography };
}

export const BIOGRAPHY_JUDGE_SYSTEM = `You review English translations of short Arabic biographies of poets.

The translation should keep every fact of the Arabic: names, family, dates, places, studies, offices, travels, works, and events. It should add nothing, and it should read as natural English prose. Names are romanized in a plain style without marks, and book titles may be translated into English. These are not errors.

The user message is JSON with the Arabic ("arabic"), the English ("english"), and the English name the catalog uses for the poet ("english_name"). The translation calls the poet by that name, so a name element that comes from it is not an error.

Score the translation:
2 = every fact is there and right, nothing is added, and it reads naturally.
1 = a minor fact is lost or blurred, or the English is stiff in places.
0 = a fact is wrong or invented (a name, a date, a place, a relation), or a large part is missing.

Return only JSON, no prose, no code fence:
{"score": 2, "errors": []}
"errors" lists short notes on what is lost or wrong.`;

export type BiographyScore = { readonly score: 0 | 1 | 2; readonly errors: readonly string[] };

export function parseBiographyScore(text: string): BiographyScore | null {
  const reply = Result.getOrNull(parseModelReply(text));
  if (typeof reply !== 'object' || reply === null) return null;
  const { score, errors } = reply as Readonly<Record<string, unknown>>;
  if (score !== 0 && score !== 1 && score !== 2) return null;
  if (!Array.isArray(errors) || !errors.every((error) => typeof error === 'string')) return null;
  return { score, errors };
}
