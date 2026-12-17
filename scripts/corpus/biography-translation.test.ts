import { describe, expect, it } from 'bun:test';

import {
  biographyWithoutSources,
  parseBiography,
  parseBiographyScore,
  type SourceBiography,
} from './biography-translation';

const source: SourceBiography = {
  slug: 'ACTi',
  name: 'أحمد السقاف',
  englishName: 'Ahmad al-Saqqaf',
  englishNickname: '',
  era: 'العصر الحديث',
  biography: 'ولد في مدينة الشحر، وتوفي على ظهر سفينة.',
};

describe('biographyWithoutSources', () => {
  it('drops the list of study sources at the end', () => {
    expect(biographyWithoutSources('ولد في حمص. مصادر الدراسة: كتاب - دمشق 1990.')).toBe(
      'ولد في حمص.'
    );
  });

  it('keeps a biography without sources', () => {
    expect(biographyWithoutSources(' ولد في حمص. ')).toBe('ولد في حمص.');
  });
});

describe('parseBiography', () => {
  it('accepts plain English and removes marks and extra spaces', () => {
    expect(parseBiography(source, 'He was born in al-Shiḥr\n\nand died at sea.')).toEqual({
      ok: true,
      biography: 'He was born in al-Shihr and died at sea.',
    });
  });

  it('refuses Arabic script, a dash, and a reply far shorter than the Arabic', () => {
    expect(parseBiography(source, 'He died \u2014 الشحر')).toEqual({
      ok: false,
      problems: [
        'the biography has Arabic script',
        'the biography has a dash',
        'the biography is 0.38 times the length of the Arabic',
      ],
    });
  });

  it('refuses an empty reply', () => {
    expect(parseBiography(source, '  ')).toEqual({
      ok: false,
      problems: ['the biography is empty'],
    });
  });
});

describe('parseBiographyScore', () => {
  it('reads a score', () => {
    expect(parseBiographyScore('{"score": 1, "errors": ["a date is lost"]}')).toEqual({
      score: 1,
      errors: ['a date is lost'],
    });
  });

  it('refuses a score out of range', () => {
    expect(parseBiographyScore('{"score": 3, "errors": []}')).toBeNull();
  });
});
