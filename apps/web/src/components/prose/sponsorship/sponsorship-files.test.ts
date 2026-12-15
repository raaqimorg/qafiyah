import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const HERE = import.meta.dirname;
const PAGE = join(HERE, '../../../pages/sponsorship.astro');

const read = (path: string) => readFileSync(path, 'utf8');

const astroFiles = readdirSync(HERE).filter((name) => name.endsWith('.astro'));

describe('sponsorship prose files', () => {
  it.each(astroFiles)('%s does not use INLINE_LINK', (name) => {
    expect(read(join(HERE, name))).not.toContain('INLINE_LINK');
  });

  it('banner preview hides inactive slides with the classes the slide script toggles', () => {
    const hidden = ['opacity-0', 'blur-sm'];
    const script = read(PAGE).match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
    const preview = read(join(HERE, 'banner-preview.astro'));
    expect(script).toContain(hidden.map((name) => `'${name}'`).join(', '));
    expect(preview).toContain(`'${hidden.join(' ')}'`);
  });
});
