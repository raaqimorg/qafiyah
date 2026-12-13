import * as v from 'valibot';

import { absoluteUrl, nodeId, parseNode, withContext, type JsonLdDocument } from './document';
import { organizationRef, organizationSchema } from './organization';
import { personRefSchema, type PersonRef } from './thing-ref';
import { websiteRef, websiteRefSchema } from './website';

const translatedPoemSchema = v.object({
  '@type': v.literal('CreativeWork'),
  '@id': v.pipe(v.string(), v.minLength(1)),
  name: v.pipe(v.string(), v.minLength(1)),
  headline: v.pipe(v.string(), v.minLength(1)),
  author: personRefSchema,
  inLanguage: v.pipe(v.string(), v.minLength(1)),
  url: absoluteUrl,
  mainEntityOfPage: v.object({ '@type': v.literal('WebPage'), '@id': absoluteUrl }),
  isPartOf: v.array(websiteRefSchema),
  translationOfWork: v.object({ '@id': absoluteUrl }),
  translator: v.optional(
    v.object({ '@type': v.literal('Person'), name: v.pipe(v.string(), v.minLength(1)) })
  ),
  description: v.pipe(v.string(), v.minLength(1)),
  text: v.pipe(v.string(), v.minLength(1)),
  publisher: organizationSchema,
});

export type TranslatedPoemDoc = JsonLdDocument<v.InferOutput<typeof translatedPoemSchema>>;

export function buildTranslatedPoem(input: {
  readonly name: string;
  readonly headline: string;
  readonly author: PersonRef;
  readonly inLanguage: string;
  readonly url: string;
  readonly originalUrl: string;
  readonly translator: string | undefined;
  readonly description: string;
  readonly text: string;
}): TranslatedPoemDoc {
  return withContext(
    parseNode(
      translatedPoemSchema,
      {
        '@type': 'CreativeWork',
        '@id': nodeId(input.url, 'creativework'),
        name: input.name,
        headline: input.headline,
        author: input.author,
        inLanguage: input.inLanguage,
        url: input.url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': input.url },
        isPartOf: [websiteRef()],
        translationOfWork: { '@id': nodeId(input.originalUrl, 'creativework') },
        ...(input.translator === undefined
          ? {}
          : { translator: { '@type': 'Person', name: input.translator } }),
        description: input.description,
        text: input.text,
        publisher: organizationRef(),
      },
      'buildTranslatedPoem'
    )
  );
}
