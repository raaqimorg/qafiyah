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
  it('names the verse count, poet, and meter, and leaves out an opening that repeats the title', () => {
    expect(
      en.poem.metaDescription({
        ...META,
        meter: 'Tawil',
        rhyme: 'Lam',
        opening: 'Halt and weep - for the memory of a love',
        openingPart: 'Halt and weep',
      })
    ).toBe(
      'Halt and weep: a poem of 80 verses by Imru al-Qais in the Tawil meter, translated from the Arabic.'
    );
  });

  it('adds the first part of the opening when it differs from the title', () => {
    expect(
      en.poem.metaDescription({
        ...META,
        opening: 'Friends, stop here - and weep with me',
        openingPart: 'Friends, stop here',
      })
    ).toBe(
      'Halt and weep: a poem of 80 verses by Imru al-Qais, translated from the Arabic. It opens: Friends, stop here'
    );
  });

  it('drops the end punctuation of a title before the colon', () => {
    expect(
      en.poem.metaDescription({ ...META, title: 'Follow me.', opening: '', openingPart: '' })
    ).toBe('Follow me: a poem of 80 verses by Imru al-Qais, translated from the Arabic.');
    expect(
      en.poem.metaDescription({
        ...META,
        title: 'Why do tears keep flowing?',
        opening: '',
        openingPart: '',
      })
    ).toBe(
      'Why do tears keep flowing: a poem of 80 verses by Imru al-Qais, translated from the Arabic.'
    );
  });

  it('leaves out an opening that matches the title apart from punctuation', () => {
    expect(
      en.poem.metaDescription({
        ...META,
        title: 'Follow me.',
        opening: 'Follow me',
        openingPart: 'Follow me',
      })
    ).toBe('Follow me: a poem of 80 verses by Imru al-Qais, translated from the Arabic.');
    expect(
      en.poem.metaDescription({
        ...META,
        title: 'Follow me',
        opening: 'Follow me,',
        openingPart: 'Follow me,',
      })
    ).toBe('Follow me: a poem of 80 verses by Imru al-Qais, translated from the Arabic.');
  });
});

describe('en.feelings', () => {
  it('titles a feeling page as verses on the feeling, as the Arabic does', () => {
    expect(en.feelings.heading('Happiness')).toBe('Verses on happiness');
    expect(en.feelings.heading('Loss of control')).toBe('Verses on loss of control');
  });
});
