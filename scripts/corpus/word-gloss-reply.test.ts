import { describe, expect, it } from 'bun:test';

import { parseGlossReply } from './word-gloss-reply';

describe('parseGlossReply', () => {
  it('reads each gloss by its number in the request', () => {
    const reply = JSON.stringify({ '1': 'from, who', '2': 'with it' });
    expect(parseGlossReply(['من', 'بها'], reply)).toEqual({
      glosses: [
        { word: 'من', gloss: 'from, who' },
        { word: 'بها', gloss: 'with it' },
      ],
      problems: [],
    });
  });

  it('reads a reply inside a code fence and tidies its spaces', () => {
    const reply = '```json\n{"1": "  my   night "}\n```';
    expect(parseGlossReply(['ليلي'], reply).glosses).toEqual([{ word: 'ليلي', gloss: 'my night' }]);
  });

  it('skips a missing word, a gloss with marks or a dash, and a long gloss', () => {
    const reply = JSON.stringify({
      '2': 'ʿayn',
      '3': 'well-being',
      '4': 'one two three four five six seven eight nine',
    });
    const result = parseGlossReply(['أ', 'عين', 'عافية', 'كلام'], reply);
    expect(result.glosses).toEqual([]);
    expect(result.problems).toHaveLength(4);
  });

  it('reports a reply that is not a JSON object', () => {
    expect(parseGlossReply(['من'], 'sorry').problems).toEqual([
      'the reply is not the expected JSON object',
    ]);
  });
});
