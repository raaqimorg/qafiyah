import { describe, expect, it } from 'bun:test';

import {
  splitParts,
  pieces,
  titleIsFirstPart,
  userMessage,
  type SourcePoem,
} from './poem-translation-request';

const poem = (title: string, count: number): SourcePoem => ({
  slug: 'rHUD',
  title,
  poet: 'امرؤ القيس',
  era: 'جاهلي',
  meter: 'الطويل',
  verses: Array.from({ length: count }, (_, index) => ({
    position: index + 1,
    content: index === 0 ? 'قِفا نَبكِ مِن ذكرَى حبيبٍ ومنزِلِ*بِسَقطِ اللِّوى' : `صدر ${index}*عجز ${index}`,
  })),
});

describe('splitParts', () => {
  it('splits at the first star', () => {
    expect(splitParts('أ*ب')).toEqual(['أ', 'ب']);
  });

  it('gives an empty second part to a single-line verse', () => {
    expect(splitParts('سطر واحد')).toEqual(['سطر واحد', '']);
  });
});

describe('pieces', () => {
  it('keeps a short poem in one piece', () => {
    expect(pieces(poem('قفا نبك', 12)).map((piece) => piece.id)).toEqual(['rHUD-0']);
  });

  it('splits a long poem into pieces of at most the given size, in order', () => {
    const split = pieces(poem('قفا نبك', 7), 3);
    expect(split.map((piece) => piece.verses.map((verse) => verse.position))).toEqual([
      [1, 2, 3],
      [4, 5, 6],
      [7],
    ]);
    expect(split.map((piece) => piece.id)).toEqual(['rHUD-0', 'rHUD-1', 'rHUD-2']);
  });
});

describe('userMessage', () => {
  it('sends each verse as two parts', () => {
    const [piece] = pieces(poem('قفا نبك', 1));
    expect(piece).toBeDefined();
    expect(JSON.parse(userMessage(piece!)).verses).toEqual([
      { position: 1, first: 'قِفا نَبكِ مِن ذكرَى حبيبٍ ومنزِلِ', second: 'بِسَقطِ اللِّوى' },
    ]);
  });
});

describe('titleIsFirstPart', () => {
  it('accepts a title that is the first part without its vowel marks', () => {
    expect(titleIsFirstPart(poem('قفا نبك من ذكرى حبيب ومنزل', 1))).toBe(true);
  });

  it('accepts a title cut short from the start of the first part', () => {
    expect(titleIsFirstPart(poem('قفا نبك', 1))).toBe(true);
  });

  it('refuses a title that differs from the first part', () => {
    expect(titleIsFirstPart(poem('المعلقة', 1))).toBe(false);
  });
});
