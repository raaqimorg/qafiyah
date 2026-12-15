import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ArabicRuns } from './arabic-runs';

const render = (text: string) => renderToStaticMarkup(<ArabicRuns text={text} />);

describe('ArabicRuns', () => {
  it('marks the Arabic run inside Latin text as Arabic', () => {
    expect(render('Alif (ا)')).toBe('Alif (<span lang="ar">ا</span>)');
  });

  it('keeps a multi-word Arabic run in one span', () => {
    expect(render('Results for حب الوطن (0 poets)')).toBe(
      'Results for <span lang="ar">حب الوطن</span> (0 poets)'
    );
  });

  it('leaves text without Latin letters untouched', () => {
    expect(render('الألف (ا)')).toBe('الألف (ا)');
  });

  it('leaves Latin text untouched', () => {
    expect(render('Meters')).toBe('Meters');
  });
});
