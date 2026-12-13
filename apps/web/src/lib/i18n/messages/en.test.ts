import { describe, expect, it } from 'vitest';

import { en } from './en';

const META = {
  title: 'Halt and weep',
  poet: 'Imru al-Qais',
  verseCount: 80,
  meter: undefined,
  rhyme: undefined,
};

describe('en.poem.metaDescription', () => {
  it('names the poet and meter, and leaves out an opening that repeats the title', () => {
    expect(en.poem.metaDescription({ ...META, meter: 'Tawil', opening: 'Halt and weep' })).toBe(
      'Halt and weep: a poem by Imru al-Qais in the Tawil meter, translated from the Arabic.'
    );
  });

  it('adds the opening when it differs from the title', () => {
    expect(en.poem.metaDescription({ ...META, opening: 'Friends, stop here' })).toBe(
      'Halt and weep: a poem by Imru al-Qais, translated from the Arabic. It opens: Friends, stop here'
    );
  });
});

describe('en.feelings', () => {
  it('titles a feeling page as verses on the feeling, as the Arabic does', () => {
    expect(en.feelings.heading('Happiness')).toBe('Verses on happiness');
    expect(en.feelings.heading('Loss of control')).toBe('Verses on loss of control');
  });
});
