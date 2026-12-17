import { SITE_URL } from '@/env';
import { BROWSABLE_TAXONOMIES } from '@/lib/browsable-taxonomies';
import { listTaxonomyTerms } from '@/lib/seo/taxonomy-pages';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { listFeelings } from '@/lib/server/feelings';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { feelingsUrl, feelingUrl, taxonomyIndexUrl, taxonomyUrl } from '@/lib/urls';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const [bySection, feelings] = await Promise.all([
    Promise.all(
      BROWSABLE_TAXONOMIES.map(async (taxonomy) => {
        const terms = await listTaxonomyTerms(taxonomy, DEFAULT_LOCALE);
        return [
          `${SITE_URL}${taxonomyIndexUrl(taxonomy)}`,
          ...terms.map((term) => `${SITE_URL}${taxonomyUrl(taxonomy, term.slug)}`),
        ];
      })
    ),
    listFeelings(),
  ]);
  const feelingUrls = [
    `${SITE_URL}${feelingsUrl()}`,
    ...feelings.map((feeling) => `${SITE_URL}${feelingUrl(feeling.slug)}`),
  ];
  return new Response(urlsetXml([...bySection.flat(), ...feelingUrls]), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
