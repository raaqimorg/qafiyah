# {NAME} API

> {NAME} is a catalog of Arabic poetry, from the pre-Islamic era to the present, to read and search. This is its public, read-only API, as JSON over HTTPS.

{NAME} is one of the largest Arabic poetry catalogs on the web: more than 330,000 poems by more than 17,000 poets, over 5.5 million verses, across 12 eras from the pre-Islamic period to today. Every poem carries its poet, era, meter, rhyme, and theme, and the search is built for Arabic (diacritics, hamza forms, attached particles, and name spellings). This API serves all of it, free, with no key needed to start, and every poem and poet comes with its {SITE} link to cite.

Base URL: {API_V1_URL}

## Documentation

- [OpenAPI spec]({API_V1_URL}/openapi.json): Machine-readable OpenAPI 3.1 document, with a description and a real example for every parameter and field
- [Interactive reference]({API_V1_URL}/docs): Rendered API docs
- [Developers]({SITE}/developers): Free API keys and usage limits

## Conventions

- Every endpoint is GET and returns JSON, except the random poem, which returns plain text.
- No API key is needed. Anonymous clients get 60 requests an hour per IP address. A free API key from {SITE}/developers, sent as the `x-api-key` header, raises this to 500 an hour, at most 10 a second, and at most 1,500 an hour from one IP address. An unknown API key counts as no API key.
- Every request to a `/v1` route counts against the limit, whatever the answer: a 304, a 400, a 404 for an unknown slug, a redirect, and the docs page and the OpenAPI file each use one. The docs page's script does not count. Responses, errors included, carry `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset` (Unix time in seconds when the window ends). A 429 or 503 carries `Retry-After` in seconds.
- Poems and poets have four-letter, case-sensitive slugs (`gnNg`, `PAKT`). Eras, meters, rhymes, themes, poem types, and collections have lowercase transliterated slugs (`jahili`, `altawil`, `meem`, `alhikma`, `amudi`, `almuallaqat`).
- A paged list is `{"data": [...], "totalCount", "pageNumber", "nextCursor", "previousCursor"}`. For the next page, send `nextCursor` back as `cursor` (in search, as `poemsCursor` or `poetsCursor`). `nextCursor` is null on the last page and `previousCursor` on the first. Send a cursor only to the list that gave it out, with the same filters. `pageNumber` counts from 1, and is null for a cursor that this API did not sign for this list and these filters. A short list is `{"data": [...]}`, and a single item is `{"data": {...}}`.
- Repeat a filter to match any of its values (`?meter=altawil&meter=alkamil`). Different filters combine with AND. An unknown query param is refused with 400, and every 400 names the parameter at fault.
- JSON responses carry an `ETag`. Send it back as `If-None-Match` to get a 304.
- Errors are `application/problem+json` (RFC 9457) with `type`, `title`, `status`, `code`, `instance`, and `detail`.
- Lists and counts hold primary poems only. A poem known in several variants is listed once, as its primary poem, and each variant links the others (`variantOf`, `variants`).
- The code is MIT.

## Poems

- [GET /v1/poems]({API_V1_URL}/poems?poet=PAKT&meter=altawil): Poems, 30 a page in catalog order. Filters: `poet`, `era`, `meter`, `rhyme`, `theme`, `collection`. A slug that matches nothing gives an empty page.
- [GET /v1/poems/{slug}]({API_V1_URL}/poems/gnNg): One poem: its verses, each as an array of parts (the two parts of a verse, or one part), a `preview`, poet, era, meter, rhyme, theme, poem type, the poet's `previousPoem` and `nextPoem`, its other `variants`, and up to 10 related poems. A former slug of a merged poem answers 301.
- [GET /v1/poems/random]({API_V1_URL}/poems/random): A random poem as plain text, never cached. The body is a poem slug, or with `?option=shareText` the share text: one verse on two lines, a blank line, and the poet's name.
- [GET /v1/poems/count]({API_V1_URL}/poems/count): The number of poems
- [GET /v1/poems/facets]({API_V1_URL}/poems/facets?poet=PAKT): One poet's meters, rhymes, and themes with poem counts, for filtering their poems. Params: `poet` (required), then `meter`, `rhyme`, and `theme` as in GET /v1/poems.
- [GET /v1/poems/slugs]({API_V1_URL}/poems/slugs): Every poem slug, 45,000 a page in the order they were added, for crawling. New poems join the last page, so a crawler that keeps the last `nextCursor` it got reads only what came after.

## Poets

- [GET /v1/poets]({API_V1_URL}/poets?era=jahili): Poets with their poem counts, 30 a page, most poems first. Params: `cursor`, the repeatable filter `era`, and `query` to search names, e.g. `?query=%D8%B2%D9%87%D9%8A%D8%B1%20%D8%A8%D9%86%20%D8%A3%D8%A8%D9%8A%20%D8%B3%D9%84%D9%85%D9%89`.
- [GET /v1/poets/{slug}]({API_V1_URL}/poets/PAKT): One poet: name, nickname, biography, era, poem count, and whether an avatar exists (served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`). A former slug of a merged poet answers 301.
- [GET /v1/poets/slugs]({API_V1_URL}/poets/slugs): Slugs of poets with at least one poem, 45,000 a page in the order they were added, for crawling

## Search

- [GET /v1/search]({API_V1_URL}/search?query=%D8%A3%D9%85%D9%86%20%D8%A3%D9%85%20%D8%A3%D9%88%D9%81%D9%89&sections=poems): Full-text search in Arabic over poems (title and verses) and poets (name and nickname), as two sections paged on their own, 20 a page. Params: `query` (up to 100 characters), `sections` (`poems`, `poets`, or both, the default), `poemsCursor`, `poetsCursor`, `exact=true` for the literal phrase only, `locale=en` to also search the English titles, verses, and names, and the repeatable filters `poet`, `era`, `meter`, `rhyme`, `theme`, `poemType`, `collection`. `era` narrows both sections and `poet` only the poems section. The meter, rhyme, theme, poem type, and collection filters apply to poems only and need `sections=poems`. Without `query` the sections are browsed instead. Each section's `totalCount` stops at 10,000, and its last page ends there.

## Classification

Each list returns every term with its counts. Each item takes the term's slug.

- [GET /v1/eras]({API_V1_URL}/eras) and [/v1/eras/{slug}]({API_V1_URL}/eras/jahili): Literary eras, oldest first, with poem and poet counts
- [GET /v1/meters]({API_V1_URL}/meters) and [/v1/meters/{slug}]({API_V1_URL}/meters/altawil): Prosodic meters, with poem and poet counts
- [GET /v1/rhymes]({API_V1_URL}/rhymes) and [/v1/rhymes/{slug}]({API_V1_URL}/rhymes/meem): Rhyme letters, with poem and poet counts
- [GET /v1/themes]({API_V1_URL}/themes) and [/v1/themes/{slug}]({API_V1_URL}/themes/alhikma): Themes, with poem counts
- [GET /v1/poem-types]({API_V1_URL}/poem-types) and [/v1/poem-types/{slug}]({API_V1_URL}/poem-types/amudi): Poem types (amudi, hurr, and nabati), with poem and poet counts
- [GET /v1/collections]({API_V1_URL}/collections) and [/v1/collections/{slug}]({API_V1_URL}/collections/almuallaqat): Curated collections, with poem counts

## Feelings

- [GET /v1/feelings]({API_V1_URL}/feelings): The feelings of the Feelings Wheel in Arabic that have verses, as a flat list in tree order. Each item counts the verses of its whole branch.
- [GET /v1/feelings/{slug}]({API_V1_URL}/feelings/alhuzn): One feeling, with the count of verses in its whole branch
- [GET /v1/feelings/{slug}/verses]({API_V1_URL}/feelings/alhuzn/verses): Classical verses that express the feeling or a feeling below it, 30 a page, the strongest first. Params: `cursor`.

## Word endings

- [GET /v1/word-endings]({API_V1_URL}/word-endings): The one-letter word endings of the words in the catalog's poems, most words first
- [GET /v1/word-endings/slugs]({API_V1_URL}/word-endings/slugs): The slug of every word ending of one to four letters that has a page
- [GET /v1/word-endings/{slug}]({API_V1_URL}/word-endings/zHmY): One word ending, with its word count, the shorter word endings inside it, and the longer word endings that have a page
- [GET /v1/word-endings/{slug}/words]({API_V1_URL}/word-endings/zHmY/words): The words that end with the word ending, 100 a page, the words that end a verse most often first. Params: `cursor`.

## MCP

- MCP server: `https://mcp.qafiyah.com/mcp`, over Streamable HTTP, with no sign-in. Its nine read-only tools call this API: `search`, `list_poems`, `get_poem`, `get_random_poem`, `list_poets`, `get_poet`, `list_terms`, `list_feelings`, and `list_feeling_verses`. Every poem and poet in a result carries its {SITE} link.
- MCP calls are counted for each client IP address, apart from the anonymous and API key request limits.

## Links

- [Website]({SITE})
- [Source code]({API_V1_URL}/go/github): MIT-licensed code, on GitHub
