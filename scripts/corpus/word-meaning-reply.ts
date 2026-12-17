type WordMeaning = {
  readonly word: string;
  readonly meaning: string;
};

export type MeaningReply = {
  readonly meanings: readonly WordMeaning[];
  readonly problems: readonly string[];
};

const ALLOWED = /^[A-Za-z]+(?:-[A-Za-z]+)*(?:[ ',]+[A-Za-z]+(?:-[A-Za-z]+)*)*'?$/;
const MAX_MEANING_WORDS = 8;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(
      text
        .trim()
        .replace(/^```[a-z]*\n?/, '')
        .replace(/\n?```$/, '')
    );
  } catch {
    return null;
  }
}

export function parseMeaningReply(words: readonly string[], text: string): MeaningReply {
  const reply = parseJson(text);
  if (!isRecord(reply))
    return { meanings: [], problems: ['the reply is not the expected JSON object'] };
  const problems: string[] = [];
  const meanings = words.flatMap((word, index) => {
    const value = reply[String(index + 1)];
    const meaning = typeof value === 'string' ? value.trim().replaceAll(/\s+/g, ' ') : '';
    if (meaning === '') {
      problems.push(`${index + 1} is missing`);
      return [];
    }
    if (!ALLOWED.test(meaning) || meaning.split(' ').length > MAX_MEANING_WORDS) {
      problems.push(`${index + 1} has the meaning "${meaning}"`);
      return [];
    }
    return [{ word, meaning }];
  });
  return { meanings, problems };
}
