import { describe, expect, test } from 'bun:test';

import { lettersOnly, stripDiacritics } from './arabic-text';

describe('stripDiacritics', () => {
  test('removes the diacritics and keeps spacing', () => {
    expect(stripDiacritics('قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ')).toBe('قفا نبك من ذكرى حبيب ومنزل');
  });

  test('leaves a line without diacritics untouched', () => {
    expect(stripDiacritics('ونسج الثلج على الطيور')).toBe('ونسج الثلج على الطيور');
  });
});

describe('lettersOnly', () => {
  test('drops diacritics, spaces, and punctuation', () => {
    expect(lettersOnly('قِفا نَبكِ مِن ذِكرى حَبيبٍ وَمَنزِلِ')).toBe('قفانبكمنذكرىحبيبومنزل');
  });

  test('gives copies with and without diacritics the same length', () => {
    expect(lettersOnly('أَلا فَاعْجِلْ')).toBe(lettersOnly('ألا فاعجل'));
  });

  test('returns empty for a line with no Arabic letters', () => {
    expect(lettersOnly('12 -- ...')).toBe('');
  });
});
