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

  it('refuses a reply that corrects itself or comments on the translation', () => {
    const notes = [
      'He was born in Jubba... Wait, I must avoid marks. He was born in Jubaa and died there in 1950.',
      'He was born in 1975. Hmm, let me correct that: he was born in Doha in 1975 and lives there.',
      'He belongs to the Anis tribe, spelled Ans in the Arabic, and lives in Sanaa, Yemen, today.',
      'The book "al-Nawair" (rendered here as "al-Nawaer") holds poems of his, printed in Cairo.',
      'He was born in Tabuk. The date appears in the source as "2441405", which I give as written.',
    ];
    for (const note of notes) {
      expect(parseBiography(source, note)).toMatchObject({
        ok: false,
        problems: expect.arrayContaining(['the biography talks about its own translation']),
      });
    }
  });

  it('accepts honest text that only looks like a note', () => {
    const honest = [
      'He excelled in the Arabic language and taught in the Arabic, Islamic, and literary sciences.',
      'He wrote "Criticism and Correction: Correcting the Correction" and worked in translation.',
      'He said to them: "Wait a little so that I may speak with you." Then he left the city.',
    ];
    for (const text of honest) {
      expect(parseBiography(source, text)).not.toMatchObject({
        problems: expect.arrayContaining(['the biography talks about its own translation']),
      });
    }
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
