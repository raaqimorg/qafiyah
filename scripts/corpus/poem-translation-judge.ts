export const JUDGE_SYSTEM = `You review English free-verse translations of classical Arabic poems. You know the classical lexicon and the standard commentaries on famous poems.

The translations aim at the sense, not the words: each Arabic verse becomes an English couplet, one line per hemistich, written as natural English verse. Small shifts of wording, image detail, or emphasis are intended and are not errors.

The user message is JSON: the poet, the title, and a list of verses, each with the Arabic ("arabic") and the English ("english"). The two English lines are separated by "*".

Score each verse:
2 = a reader of the English gets what the verse says, and it reads as natural English verse.
1 = the sense mostly survives, but a part of it is lost or bent, or the English is stiff, unclear, or reads as a gloss rather than a line of verse.
0 = the English says something the verse does not: the central image or claim is wrong, the actor or negation is reversed, a common noun became a name, or the verse is missing or unreadable.

Return only JSON, no prose, no code fence:
{"verses": [{"position": 1, "score": 2, "error": ""}, ...]}
"error" is empty for 2, otherwise a short note on what is lost or wrong.`;

export type VerseScore = {
  readonly position: number;
  readonly score: 0 | 1 | 2;
  readonly error: string;
};

function isScore(value: unknown): value is VerseScore {
  if (typeof value !== 'object' || value === null) return false;
  const { position, score, error } = value as Readonly<Record<string, unknown>>;
  return (
    typeof position === 'number' &&
    (score === 0 || score === 1 || score === 2) &&
    typeof error === 'string'
  );
}

export function parseScores(text: string): VerseScore[] | null {
  try {
    const reply: unknown = JSON.parse(
      text
        .trim()
        .replace(/^```[a-z]*\n?/, '')
        .replace(/\n?```$/, '')
    );
    if (typeof reply !== 'object' || reply === null) return null;
    const verses = (reply as Readonly<Record<string, unknown>>)['verses'];
    return Array.isArray(verses) && verses.every((verse) => isScore(verse)) ? verses : null;
  } catch {
    return null;
  }
}
