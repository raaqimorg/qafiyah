export type SourceBio = {
  readonly slug: string;
  readonly name: string;
  readonly englishName: string;
  readonly englishNickname: string;
  readonly era: string;
  readonly bio: string;
};

export type BioReply =
  | { readonly ok: true; readonly bio: string }
  | { readonly ok: false; readonly problems: readonly string[] };

const SOURCES_HEADING = 'مصادر الدراسة';
const MIN_LENGTH_RATIO = 0.5;
const MAX_LENGTH_RATIO = 3;

export function bioWithoutSources(bio: string): string {
  return (bio.split(SOURCES_HEADING)[0] ?? '').trim();
}

export function bioMessage(source: SourceBio): string {
  return JSON.stringify({
    name: source.name,
    english_name: source.englishName,
    english_nickname: source.englishNickname,
    era: source.era,
    bio: source.bio,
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

export function parseBio(source: SourceBio, text: string): BioReply {
  const bio = plainText(text.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, ''));
  const problems: string[] = [];
  if (bio === '') problems.push('the bio is empty');
  if (/[\u0600-\u06FF]/.test(bio)) problems.push('the bio has Arabic script');
  else if (/[^\u0020-\u007E‘’“”]/.test(bio)) problems.push('the bio has a non-ASCII character');
  if (/[\u2013\u2014]/.test(bio)) problems.push('the bio has a dash');
  const ratio = bio.length / source.bio.length;
  if (bio !== '' && (ratio < MIN_LENGTH_RATIO || ratio > MAX_LENGTH_RATIO))
    problems.push(`the bio is ${ratio.toFixed(2)} times the length of the Arabic`);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, bio };
}

export const BIO_JUDGE_SYSTEM = `You review English translations of short Arabic biographies of poets.

The translation should keep every fact of the Arabic: names, family, dates, places, studies, offices, travels, works, and events. It should add nothing, and it should read as natural English prose. Names are romanized in a plain style without marks, and book titles may be translated into English. These are not errors.

The user message is JSON with the Arabic ("arabic"), the English ("english"), and the English name the catalog uses for the poet ("english_name"). The translation calls the poet by that name, so a name element that comes from it is not an error.

Score the translation:
2 = every fact is there and right, nothing is added, and it reads naturally.
1 = a minor fact is lost or blurred, or the English is stiff in places.
0 = a fact is wrong or invented (a name, a date, a place, a relation), or a large part is missing.

Return only JSON, no prose, no code fence:
{"score": 2, "errors": []}
"errors" lists short notes on what is lost or wrong.`;

export type BioScore = { readonly score: 0 | 1 | 2; readonly errors: readonly string[] };

export function parseBioScore(text: string): BioScore | null {
  try {
    const reply: unknown = JSON.parse(
      text
        .trim()
        .replace(/^```[a-z]*\n?/, '')
        .replace(/\n?```$/, '')
    );
    if (typeof reply !== 'object' || reply === null) return null;
    const { score, errors } = reply as Readonly<Record<string, unknown>>;
    if (score !== 0 && score !== 1 && score !== 2) return null;
    if (!Array.isArray(errors) || !errors.every((error) => typeof error === 'string')) return null;
    return { score, errors };
  } catch {
    return null;
  }
}
