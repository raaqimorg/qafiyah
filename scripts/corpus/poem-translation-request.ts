import { lettersOnly } from './arabic-text';

export const PIECE_VERSES = 150;

type PoemVerse = { readonly position: number; readonly content: string };

export type SourcePoem = {
  readonly slug: string;
  readonly title: string;
  readonly poet: string;
  readonly era: string;
  readonly meter: string;
  readonly verses: readonly PoemVerse[];
};

export type Piece = {
  readonly id: string;
  readonly poem: SourcePoem;
  readonly verses: readonly PoemVerse[];
};

export function splitParts(content: string): readonly [first: string, second: string] {
  const star = content.indexOf('*');
  return star === -1 ? [content, ''] : [content.slice(0, star), content.slice(star + 1)];
}

export function pieces(poem: SourcePoem, size = PIECE_VERSES): Piece[] {
  return Array.from({ length: Math.ceil(poem.verses.length / size) }, (_, index) => ({
    id: `${poem.slug}-${index}`,
    poem,
    verses: poem.verses.slice(index * size, (index + 1) * size),
  }));
}

export function userMessage(piece: Piece): string {
  return JSON.stringify({
    title: piece.poem.title,
    poet: piece.poem.poet,
    era: piece.poem.era,
    meter: piece.poem.meter,
    verses: piece.verses.map((verse) => {
      const [first, second] = splitParts(verse.content);
      return { position: verse.position, first, second };
    }),
  });
}

export function titleIsFirstPart(poem: SourcePoem): boolean {
  const first = poem.verses[0];
  if (first === undefined) return false;
  const title = lettersOnly(poem.title);
  return title !== '' && lettersOnly(splitParts(first.content)[0]).startsWith(title);
}
