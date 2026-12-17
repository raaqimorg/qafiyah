import type { components } from '@/lib/generated/openapi/schema.gen';

type Schemas = components['schemas'];

export type Poem = Schemas['Poem'];
export type PoemSummary = Schemas['PoemSummary'];
export type Poet = Schemas['Poet'];
export type PoetSummary = Schemas['PoetSummary'];
export type PoetRef = Schemas['PoetRef'];
export type TermStats = Schemas['TermStats'];
export type Facets = Schemas['Facets'];
export type Feeling = Schemas['Feeling'];
export type FeelingVerse = Schemas['FeelingVerse'];
export type WordEnding = Schemas['WordEnding'];
export type WordEndingSummary = Schemas['WordEndingSummary'];
export type WordEndingWord = Schemas['WordEndingWord'];
export type PoetSitemapEntry = Schemas['PoetSitemapEntry'];
export type SearchResponse = Schemas['SearchResponse'];
export type PoemSearchResult = Schemas['PageResponse_PoemSearchResult']['data'][number];
export type PoetSearchResult = Schemas['PageResponse_PoetSearchResult']['data'][number];
export type PoemSummaryPage = Schemas['PageResponse_PoemSummary'];
export type PoetSummaryPage = Schemas['PageResponse_PoetSummary'];
export type FeelingVersePage = Schemas['PageResponse_FeelingVerse'];
export type WordEndingWordPage = Schemas['PageResponse_WordEndingWord'];
