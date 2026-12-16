import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import RateLimitsAr from './rate-limits/ar.astro';
import RateLimitsEn from './rate-limits/en.astro';
import SponsorshipAr from './sponsorship/ar.astro';
import SponsorshipEn from './sponsorship/en.astro';

const PAGES = [
  ['rate-limits ar', RateLimitsAr],
  ['rate-limits en', RateLimitsEn],
  ['sponsorship ar', SponsorshipAr],
  ['sponsorship en', SponsorshipEn],
] as const;

describe('prose lists', () => {
  it.each(PAGES)(
    'keeps list semantics on every list without a marker in %s',
    async (_name, component) => {
      const container = await AstroContainer.create({
        renderers: await loadRenderers([getContainerRenderer()]),
      });
      const html = await container.renderToString(component);
      const lists = [...html.matchAll(/<(?:ul|ol)\b[^>]*>/g)].map(([tag]) => tag);
      expect(lists.length).toBeGreaterThan(0);
      for (const tag of lists) {
        if (!/\blist-(disc|decimal|arabic-indic)\b/.test(tag)) expect(tag).toContain('role="list"');
      }
    }
  );
});
