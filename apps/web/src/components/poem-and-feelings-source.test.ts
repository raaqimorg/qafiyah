import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

describe('shared click helper', () => {
  it('has the random poem button use isPlainClick', () => {
    const source = read('components/poem/random-poem-button.tsx');
    expect(source).toContain('isPlainClick');
    expect(source).not.toContain('event.metaKey');
  });
});

describe('count line', () => {
  it('uses the note pair on the poet poems count', () => {
    expect(read('components/poet/poet-poems.tsx')).not.toContain('text-caption text-text-subtle');
  });
});

describe('feelings pages', () => {
  it('share one page wrapper instead of repeating its class string', () => {
    for (const page of ['pages/feelings/index.astro', 'pages/feelings/[slug].astro']) {
      expect(read(page)).not.toContain('max-w-(--container-reading)');
    }
  });
});

describe('poet poems island', () => {
  it('reads messages one way', () => {
    const source = read('components/poet/poet-poems.tsx');
    expect(source).not.toContain('useMessages(props.locale)');
  });
});
