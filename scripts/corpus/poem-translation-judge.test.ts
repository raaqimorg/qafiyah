import { describe, expect, it } from 'bun:test';

import { parseScores } from './poem-translation-judge';

describe('parseScores', () => {
  it('reads the verse scores', () => {
    expect(
      parseScores(
        '{"verses":[{"position":1,"score":2,"error":""},{"position":2,"score":0,"error":"wrong actor"}]}'
      )
    ).toEqual([
      { position: 1, score: 2, error: '' },
      { position: 2, score: 0, error: 'wrong actor' },
    ]);
  });

  it('refuses a score outside 0 to 2', () => {
    expect(parseScores('{"verses":[{"position":1,"score":3,"error":""}]}')).toBeNull();
  });

  it('refuses prose', () => {
    expect(parseScores('All verses look right.')).toBeNull();
  });
});
