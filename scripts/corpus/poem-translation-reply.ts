import { halves, type Piece } from './poem-translation-request';

const MAX_HALF_WORDS = 24;

export type TranslatedVerse = { readonly position: number; readonly content: string };

export type PieceReply =
  | { readonly ok: true; readonly title: string; readonly verses: readonly TranslatedVerse[] }
  | { readonly ok: false; readonly problems: readonly string[] };

const FORBIDDEN = [
  { pattern: /\*/, problem: 'has a *' },
  { pattern: /[[\](){}]/, problem: 'has a bracket' },
  { pattern: /[\u2013\u2014]/, problem: 'has a dash' },
  { pattern: /[^\u0020-\u007E‘’“”]/, problem: 'has a non-ASCII character' },
] as const;

function textProblems(label: string, text: string): string[] {
  const problems = FORBIDDEN.filter(({ pattern }) => pattern.test(text)).map(
    ({ problem }) => `${label} ${problem}`
  );
  if (text.trim().split(/\s+/).length > MAX_HALF_WORDS)
    problems.push(`${label} has more than ${MAX_HALF_WORDS} words`);
  return problems;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function plainText(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036F\u02BB-\u02BF]/g, '')
    .replaceAll('\u2026', '...')
    .trim();
}

function stringField(record: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' ? plainText(value) : null;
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

export function parseReply(piece: Piece, text: string, needsTitle: boolean): PieceReply {
  const reply = parseJson(text);
  if (!isRecord(reply) || !Array.isArray(reply['verses']))
    return { ok: false, problems: ['the reply is not the expected JSON object'] };
  const title = stringField(reply, 'title') ?? '';
  const problems = needsTitle ? textProblems('the title', title) : [];
  if (needsTitle && title === '') problems.push('the title is empty');
  const byPosition = new Map(
    reply['verses'].filter(isRecord).map((verse) => [verse['position'], verse] as const)
  );
  const verses = piece.verses.map((source) => {
    const label = `verse ${source.position}`;
    const verse = byPosition.get(source.position);
    if (verse === undefined) {
      problems.push(`${label} is missing`);
      return { position: source.position, content: '' };
    }
    const first = stringField(verse, 'first') ?? '';
    const second = stringField(verse, 'second') ?? '';
    const wantsSecond = halves(source.content)[1].trim() !== '';
    if (first === '') problems.push(`${label} has no first half`);
    if (wantsSecond && second === '') problems.push(`${label} has no second half`);
    problems.push(
      ...textProblems(`${label} first`, first),
      ...textProblems(`${label} second`, second)
    );
    const single = second === '' ? first : `${first} ${second}`;
    return { position: source.position, content: wantsSecond ? `${first}*${second}` : single };
  });
  if (byPosition.size !== piece.verses.length)
    problems.push(`${byPosition.size} verses for ${piece.verses.length}`);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, title, verses };
}
