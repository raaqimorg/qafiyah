import { describe, expect, it } from 'bun:test';

import { parseMeaningReply } from './word-meaning-reply';

describe('parseMeaningReply', () => {
  it('reads each meaning by its number in the request', () => {
    const reply = JSON.stringify({ '1': 'from, who', '2': 'with it' });
    expect(parseMeaningReply(['من', 'بها'], reply)).toEqual({
      meanings: [
        { word: 'من', meaning: 'from, who' },
        { word: 'بها', meaning: 'with it' },
      ],
      problems: [],
    });
  });

  it('reads a reply inside a code fence and tidies its spaces', () => {
    const reply = '```json\n{"1": "  my   night "}\n```';
    expect(parseMeaningReply(['ليلي'], reply).meanings).toEqual([
      { word: 'ليلي', meaning: 'my night' },
    ]);
  });

  it('keeps a hyphen inside a compound word', () => {
    const reply = JSON.stringify({ '1': 'dark-eyed' });
    expect(parseMeaningReply(['أحور'], reply).meanings).toEqual([
      { word: 'أحور', meaning: 'dark-eyed' },
    ]);
  });

  it('skips a missing word, a meaning with marks a loose hyphen, and a long meaning', () => {
    const reply = JSON.stringify({
      '2': 'ʿayn',
      '3': 'well -',
      '4': 'one two three four five six seven eight nine',
    });
    const result = parseMeaningReply(['أ', 'عين', 'عافية', 'كلام'], reply);
    expect(result.meanings).toEqual([]);
    expect(result.problems).toHaveLength(4);
  });

  it('reports a reply that is not a JSON object', () => {
    expect(parseMeaningReply(['من'], 'sorry').problems).toEqual([
      'the reply is not the expected JSON object',
    ]);
  });
});
