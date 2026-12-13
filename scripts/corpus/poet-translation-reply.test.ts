import { describe, expect, it } from 'bun:test';

import { parsePoetReply, type SourcePoet } from './poet-translation-reply';

const source = (slug: string, nickname = ''): SourcePoet => ({
  slug,
  name: 'اسم',
  nickname,
  era: 'عباسي',
  death_ce: null,
});

describe('parsePoetReply', () => {
  it('reads each poet by slug, in the order of the input', () => {
    const reply = JSON.stringify({
      poets: [
        { slug: 'tQHW', name: 'Abu Nuwas', nickname: '' },
        { slug: 'yoFB', name: 'Ibn al-Rumi', nickname: 'abu al-Hasan' },
      ],
    });
    expect(parsePoetReply([source('yoFB', 'كنية'), source('tQHW')], reply)).toEqual({
      problems: [],
      poets: [
        { slug: 'yoFB', name: 'Ibn al-Rumi', nickname: 'Abu al-Hasan' },
        { slug: 'tQHW', name: 'Abu Nuwas', nickname: null },
      ],
    });
  });

  it('drops a nickname that repeats the name, and one the input does not have', () => {
    const reply = JSON.stringify({
      poets: [
        { slug: 'yoFB', name: 'Ibn al-Rumi', nickname: 'Ibn al-Rumi' },
        { slug: 'tQHW', name: 'Abu Nuwas', nickname: 'Al-Hakami' },
      ],
    });
    const result = parsePoetReply([source('yoFB', 'كنية'), source('tQHW')], reply);
    expect(result.poets.map((poet) => poet.nickname)).toEqual([null, null]);
  });

  it('keeps a list of names in a nickname, with commas', () => {
    const reply = JSON.stringify({
      poets: [{ slug: 'YjMQ', name: 'Ibn Aqil', nickname: 'Dhu al-Manaqib; Abu al-Wafa' }],
    });
    const result = parsePoetReply([source('YjMQ', 'كنية')], reply);
    expect(result.poets[0]?.nickname).toBe('Dhu al-Manaqib, Abu al-Wafa');
  });

  it("accepts the apostrophe of Imru' al-Qais", () => {
    const reply = JSON.stringify({
      poets: [{ slug: 'rHUD', name: "Imru' al-Qais", nickname: '' }],
    });
    expect(parsePoetReply([source('rHUD')], reply).problems).toEqual([]);
  });

  it('skips a missing poet and a bad name, and keeps a poet whose nickname is bad', () => {
    const reply = JSON.stringify({
      poets: [
        { slug: 'aaaa', name: 'Abū Nuwās', nickname: '' },
        { slug: 'bbbb', name: 'Ibn Rashiq', nickname: 'Abu Ali (al-Qayrawani)' },
      ],
    });
    expect(parsePoetReply([source('aaaa'), source('bbbb', 'كنية'), source('cccc')], reply)).toEqual(
      {
        poets: [{ slug: 'bbbb', name: 'Ibn Rashiq', nickname: null }],
        problems: [
          'aaaa has the name "Abū Nuwās"',
          'bbbb has the nickname "Abu Ali (al-Qayrawani)", kept without it',
          'cccc is missing',
        ],
      }
    );
  });

  it('refuses prose', () => {
    expect(parsePoetReply([source('aaaa')], 'Here are the names.')).toEqual({
      poets: [],
      problems: ['the reply is not the expected JSON object'],
    });
  });
});
