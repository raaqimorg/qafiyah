import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('SponsorBeam', () => {
  it('rounds the fallback dash like the banner, since Safari ignores the CSS rx property', () => {
    const radius = read('../../styles/globals.css').match(/--radius-md: (\d+)px;/u)?.[1];
    const rx = read('./sponsor-beam.astro').match(/rx="(\d+)"/u)?.[1];
    expect(radius).toBeDefined();
    expect(rx).toBe(radius);
  });
});
