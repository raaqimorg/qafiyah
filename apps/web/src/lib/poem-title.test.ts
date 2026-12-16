import { describe, expect, it } from 'vitest';

import { cleanPoemTitle } from './poem-title';

describe('cleanPoemTitle', () => {
  it('removes straight quote marks around a title', () => {
    expect(cleanPoemTitle('"أقول للائمي"')).toBe('أقول للائمي');
  });

  it('removes straight quote marks inside a title', () => {
    expect(cleanPoemTitle('قال "نعم" ومضى')).toBe('قال نعم ومضى');
  });

  it('leaves a title with no quote marks as it is', () => {
    expect(cleanPoemTitle('البردة')).toBe('البردة');
  });
});
