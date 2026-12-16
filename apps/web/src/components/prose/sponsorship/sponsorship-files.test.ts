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
    const page = read(PAGE);
    const start = page.indexOf('<script>') + '<script>'.length;
    const script = page.slice(start, page.indexOf('</script>', start));
    const preview = read(join(HERE, 'banner-preview.astro'));
    expect(script).toContain(hidden.map((name) => `'${name}'`).join(', '));
    expect(preview).toContain(`'${hidden.join(' ')}'`);
  });

  it('lets a stat cell shrink and break a long value, so the panel does not clip it', () => {
    const panel = read(join(HERE, 'stats-panel.astro'));
    expect(panel).toMatch(/<div class="[^"]*\bmin-w-0\b[^"]*">\s*<dt class="[^"]*wrap-anywhere/);
    expect(panel).toMatch(/<dd class="[^"]*wrap-anywhere[^"]*">\{stat\.value\}/);
  });

  it('lets a country name wrap beside its share', () => {
    const panel = read(join(HERE, 'stats-panel.astro'));
    expect(panel).toMatch(/<span class="[^"]*min-w-0[^"]*wrap-anywhere[^"]*">\{countryName/);
  });

  it('wraps the plan heading row, the price line, and the daily rate', () => {
    const plans = read(join(HERE, 'plan-list.astro'));
    expect(plans).toMatch(/<div class="flex flex-wrap items-center justify-between/);
    expect(plans).toMatch(/<p class="flex flex-wrap items-baseline/);
    expect(plans).toMatch(/<p class="[^"]*wrap-anywhere[^"]*">\s*\{perDay/);
  });

  it.each(['ar.astro', 'en.astro'])('%s breaks the booking address in the steps list', (name) => {
    expect(read(join(HERE, name))).toMatch(
      /href=\{BOOKING_URL\} class=\{cn\(textLinkVariants\(\), 'wrap-anywhere'\)\}/
    );
  });

  it('keeps the best value badge inside its card', () => {
    expect(read(join(HERE, 'plan-list.astro'))).toContain("badgeVariants({ variant: 'brand' })");
  });
});
