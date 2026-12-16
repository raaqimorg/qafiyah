import { describe, expect, it } from 'bun:test';

import { parseReply } from './poem-translation-reply';
import { pieces, type SourcePoem } from './poem-translation-request';

const poem: SourcePoem = {
  slug: 'rHUD',
  title: 'قفا نبك',
  poet: 'امرؤ القيس',
  era: 'جاهلي',
  meter: 'الطويل',
  verses: [
    { position: 1, content: 'قفا نبك*بسقط اللوى' },
    { position: 2, content: 'سطر واحد' },
  ],
};
const [piece] = pieces(poem);

const reply = (verses: readonly object[], title = 'Halt, my friends'): string =>
  JSON.stringify({ verses, title });

describe('parseReply', () => {
  it('joins each couplet with a star and keeps single lines whole', () => {
    const result = parseReply(
      piece!,
      reply([
        {
          position: 1,
          gloss: 'the poet asks',
          first: 'Halt, my friends, and weep',
          second: 'where the sands bend',
        },
        { position: 2, gloss: 'one line', first: 'A single line', second: '' },
      ]),
      false
    );
    expect(result).toEqual({
      ok: true,
      title: 'Halt, my friends',
      verses: [
        { position: 1, content: 'Halt, my friends, and weep*where the sands bend' },
        { position: 2, content: 'A single line' },
      ],
    });
  });

  it('strips a code fence', () => {
    const fenced = `\`\`\`json\n${reply([
      { position: 1, first: 'a', second: 'b' },
      { position: 2, first: 'c', second: '' },
    ])}\n\`\`\``;
    expect(parseReply(piece!, fenced, false).ok).toBe(true);
  });

  it('refuses a missing half, a star, a dash, a bracket, Arabic, and a long half', () => {
    const result = parseReply(
      piece!,
      reply([
        { position: 1, first: 'one*two (note) \u2014 ق', second: '' },
        { position: 2, first: Array.from({ length: 25 }, () => 'word').join(' '), second: 'extra' },
      ]),
      false
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toEqual([
      'verse 1 has no second half',
      'verse 1 first has a *',
      'verse 1 first has a bracket',
      'verse 1 first has a dash',
      'verse 1 first has a non-ASCII character',
      'verse 2 first has more than 24 words',
    ]);
  });

  it('removes transliteration marks from names', () => {
    const result = parseReply(
      piece!,
      reply([
        {
          position: 1,
          first: 'We lived at Sala\u02BF and \u1E62\u0101lih',
          second: 'and waited\u2026',
        },
        { position: 2, first: 'c', second: '' },
      ]),
      false
    );
    expect(result.ok && result.verses[0]).toEqual({
      position: 1,
      content: 'We lived at Sala and Salih*and waited...',
    });
  });

  it('joins the two lines of a single-line verse into one', () => {
    const result = parseReply(
      piece!,
      reply([
        { position: 1, first: 'a', second: 'b' },
        { position: 2, first: 'A long single line', second: 'that the model broke in two' },
      ]),
      false
    );
    expect(result.ok && result.verses[1]).toEqual({
      position: 2,
      content: 'A long single line that the model broke in two',
    });
  });

  it('refuses a reply that skips a verse', () => {
    const result = parseReply(piece!, reply([{ position: 1, first: 'a', second: 'b' }]), false);
    expect(result).toEqual({ ok: false, problems: ['verse 2 is missing', '1 verses for 2'] });
  });

  it('checks the title only when the poem needs one', () => {
    const verses = [
      { position: 1, first: 'a', second: 'b' },
      { position: 2, first: 'c', second: '' },
    ];
    expect(parseReply(piece!, reply(verses, ''), false).ok).toBe(true);
    expect(parseReply(piece!, reply(verses, ''), true)).toEqual({
      ok: false,
      problems: ['the title is empty'],
    });
  });

  it('refuses prose', () => {
    expect(parseReply(piece!, 'Here is the translation.', false)).toEqual({
      ok: false,
      problems: ['the reply is not the expected JSON object'],
    });
  });
});
