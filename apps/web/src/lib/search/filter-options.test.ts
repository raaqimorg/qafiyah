import { describe, expect, it } from 'vitest';

import { sortMeterOptions } from './filter-options';

describe('sortMeterOptions', () => {
  it('orders the standard meters by their classical order first', () => {
    const options = [
      { value: 'alrajz', label: 'الرجز', poemCount: 10 },
      { value: 'altawil', label: 'الطويل', poemCount: 5 },
      { value: 'custom', label: 'مخصص', poemCount: 7 },
    ];
    expect(sortMeterOptions(options).map((o) => o.value)).toEqual(['altawil', 'alrajz', 'custom']);
  });

  it('sorts unknown meters after the standard ones by poem count descending', () => {
    const options = [
      { value: 'a', label: 'أ', poemCount: 2 },
      { value: 'b', label: 'ب', poemCount: 9 },
    ];
    expect(sortMeterOptions(options).map((o) => o.value)).toEqual(['b', 'a']);
  });
});
