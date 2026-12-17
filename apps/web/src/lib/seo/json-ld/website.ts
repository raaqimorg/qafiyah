import * as v from 'valibot';

import { SITE_URL } from '@/env';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { SITE_NAME_AR, SITE_NAME_EN, SITE_TAGLINE_AR } from '@/lib/seo/site';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

import { absoluteUrl, parseNode, withContext, type JsonLdDocument } from './document';
import { organizationRef, organizationSchema } from './organization';

const WEBSITE_ID = `${SITE_URL}/#website`;

const searchActionSchema = v.object({
  '@type': v.literal('SearchAction'),
  target: v.pipe(v.string(), v.minLength(1)),
  'query-input': v.pipe(v.string(), v.minLength(1)),
});

export const websiteRefSchema = v.object({
  '@type': v.literal('WebSite'),
  '@id': v.pipe(v.string(), v.minLength(1)),
  name: v.pipe(v.string(), v.minLength(1)),
  url: absoluteUrl,
});

const websiteNodeSchema = v.intersect([
  websiteRefSchema,
  v.object({
    alternateName: v.array(v.pipe(v.string(), v.minLength(1))),
    description: v.pipe(v.string(), v.minLength(1)),
    inLanguage: v.pipe(v.string(), v.minLength(1)),
    publisher: organizationSchema,
    potentialAction: searchActionSchema,
  }),
]);

export type WebSiteRefNode = v.InferOutput<typeof websiteRefSchema>;
type WebSiteNode = v.InferOutput<typeof websiteNodeSchema>;
export type WebSiteDoc = JsonLdDocument<WebSiteNode>;

function buildWebsiteRefFields(): WebSiteRefNode {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: SITE_NAME_AR,
    url: `${SITE_URL}/`,
  };
}

export function websiteRef(): WebSiteRefNode {
  return parseNode(websiteRefSchema, buildWebsiteRefFields(), 'websiteRef');
}

export function websiteNode(locale: Locale = DEFAULT_LOCALE): WebSiteDoc {
  const messages = messagesFor(locale);
  const fields: WebSiteNode = {
    ...buildWebsiteRefFields(),
    alternateName: [SITE_TAGLINE_AR, SITE_NAME_EN],
    description: messages.homeDescription,
    inLanguage: LOCALES[locale].htmlLang,
    publisher: organizationRef(),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}${pathForLocale(locale, '/')}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
  return withContext(parseNode(websiteNodeSchema, fields, 'websiteNode'));
}
