import { describe, expect, it } from 'bun:test';

import { bioWithoutSources, parseBio, parseBioScore, type SourceBio } from './bio-translation';

const source: SourceBio = {
  slug: 'ACTi',
  name: 'أحمد السقاف',
  englishName: 'Ahmad al-Saqqaf',
  englishNickname: '',
  era: 'العصر الحديث',
  bio: 'ولد في مدينة الشحر، وتوفي على ظهر سفينة.',
};

describe('bioWithoutSources', () => {
  it('drops the list of study sources at the end', () => {
    expect(bioWithoutSources('ولد في حمص. مصادر الدراسة: كتاب - دمشق 1990.')).toBe('ولد في حمص.');
  });

  it('keeps a bio without sources', () => {
    expect(bioWithoutSources(' ولد في حمص. ')).toBe('ولد في حمص.');
  });
});

describe('parseBio', () => {
  it('accepts plain English and removes marks and extra spaces', () => {
    expect(parseBio(source, 'He was born in al-Shiḥr\n\nand died at sea.')).toEqual({
      ok: true,
      bio: 'He was born in al-Shihr and died at sea.',
    });
  });

  it('refuses Arabic script, a dash, and a reply far shorter than the Arabic', () => {
    expect(parseBio(source, 'He died \u2014 الشحر')).toEqual({
      ok: false,
      problems: [
        'the bio has Arabic script',
        'the bio has a dash',
        'the bio is 0.38 times the length of the Arabic',
      ],
    });
  });

  it('refuses an empty reply', () => {
    expect(parseBio(source, '  ')).toEqual({ ok: false, problems: ['the bio is empty'] });
  });
});

describe('parseBioScore', () => {
  it('reads a score', () => {
    expect(parseBioScore('{"score": 1, "errors": ["a date is lost"]}')).toEqual({
      score: 1,
      errors: ['a date is lost'],
    });
  });

  it('refuses a score out of range', () => {
    expect(parseBioScore('{"score": 3, "errors": []}')).toBeNull();
  });
});
