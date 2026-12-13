type WordGloss = {
  readonly word: string;
  readonly gloss: string;
};

export type GlossReply = {
  readonly glosses: readonly WordGloss[];
  readonly problems: readonly string[];
};

const ALLOWED = /^[A-Za-z]+(?:-[A-Za-z]+)*(?:[ ',]+[A-Za-z]+(?:-[A-Za-z]+)*)*'?$/;
const MAX_GLOSS_WORDS = 8;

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

export function parseGlossReply(words: readonly string[], text: string): GlossReply {
  const reply = parseJson(text);
  if (!isRecord(reply))
    return { glosses: [], problems: ['the reply is not the expected JSON object'] };
  const problems: string[] = [];
  const glosses = words.flatMap((word, index) => {
    const value = reply[String(index + 1)];
    const gloss = typeof value === 'string' ? value.trim().replaceAll(/\s+/g, ' ') : '';
    if (gloss === '') {
      problems.push(`${index + 1} is missing`);
      return [];
    }
    if (!ALLOWED.test(gloss) || gloss.split(' ').length > MAX_GLOSS_WORDS) {
      problems.push(`${index + 1} has the gloss "${gloss}"`);
      return [];
    }
    return [{ word, gloss }];
  });
  return { glosses, problems };
}
