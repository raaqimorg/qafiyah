# Domain Model

This doc says what a poem, poet, meter, rhyme, era, theme, and collection mean in Qafiyah. It is for a contributor who does not already know classical Arabic prosody. It explains concepts, not implementation. For the internals of the schema and the modules, see `apps/api/AGENTS.md` and `apps/web/AGENTS.md`.

## Vocabulary

Every app, table, route, field, file, and doc uses these names. A name in the "Replaces" column must not appear in new code. Until its app's refactor stage renames it, an old name can still be in the code.

Forms at each boundary:

- Tables: `snake_case`, plural (`poems`). Columns: `snake_case` (`variant_of_id`).
- Rust: types in `PascalCase` (`Poem`), functions and modules in `snake_case`.
- Routes: `kebab-case`, plural (`/v1/word-endings`).
- JSON fields, query parameters, and TypeScript: `camelCase` (`variantOf`).
- Website URLs are public and keep their names. The search text is `?q=` on the website and `query` in the API. The word ending pages are at `/words`. See `docs/exceptions.md` ("Public website URLs keep their names").

### Domain

| Name                  | Arabic       | Meaning                                                                                                                                                               | Replaces                                                                                                                 |
| --------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| catalog               |              | What Qafiyah is to the public: the whole data set that the site, the API and the MCP server serve.                                                                    | none                                                                                                                     |
| corpus                |              | The poems, poets, and their data in the corpus database, as code and maintainers see them. The accounts database is not part of it.                                   | none                                                                                                                     |
| poem                  | قصيدة        | One catalog poem.                                                                                                                                                     | `PoemRecord`, `PoemLink`, `PoemNavRef`, `PoemDetail`, `PoemListItem` (see the type shapes in `docs/code-conventions.md`) |
| poet                  | شاعر         | The author of poems.                                                                                                                                                  | `PoetStats`, `PoetProfile`, `PoetBrief`, `PoetListing`, `PoetListItem`                                                   |
| verse                 | بيت          | One stored line of a poem, of any poem type.                                                                                                                          | line, row, entry, halves, the JSON key `lines`                                                                           |
| part                  | شطر          | One piece of a verse, split at `*`. In an `amudi` or `nabati` poem, a part is a hemistich. The docs keep the word hemistich only where every verse has two parts.     | half, `halves`, hemistich (in code)                                                                                      |
| variant               | رواية        | Another text of the same poem. The main text is the **primary**.                                                                                                      | recension, reading, family                                                                                               |
| primary               |              | The variant that the site shows as the main text. Its `variant_of_id` is NULL.                                                                                        | main text, canonical poem                                                                                                |
| variant source        | مصدر الرواية | Who narrated, edited, or vocalized a variant.                                                                                                                         | `poems.source`                                                                                                           |
| poem type             | نوع القصيدة  | The poem's form: `amudi`, `hurr`, or `nabati`.                                                                                                                        | form, verse form, classical layout                                                                                       |
| meter                 | بحر          | The metrical pattern of a poem.                                                                                                                                       | none                                                                                                                     |
| foot                  | تفعيلة       | One unit of a meter, such as فعولن (fa'ulun).                                                                                                                         | tafeela, taf'ila (in code)                                                                                               |
| variation             | زحاف، علة    | An allowed change to a foot, such as qabd. The changes that occur only at the end of a part (the 'ilal) are variations too.                                           | zihaf, illa (in code)                                                                                                    |
| scansion              | تقطيع        | The pattern of moving (`1`) and silent (`0`) sounds of a part.                                                                                                        | binary, arudi pattern                                                                                                    |
| shape                 | هيئة         | How much of a meter a poem uses: full, majzu', mashtur, manhuk, and the others. A shape that has its own meters row, such as `majzualkamil`, is filed under that row. | form (that word is the poem type's)                                                                                      |
| rhyme                 | قافية        | The rhyme of a poem, by its rhyme `letter`.                                                                                                                           | rawi, rawiy, qafiya, letters                                                                                             |
| rhyme letter          | حرف الروي    | The consonant that every verse of a poem ends on. It names the rhyme. The rhyme pages say روي.                                                                        | none                                                                                                                     |
| era                   | عصر          | The period of a poet. A poem has its poet's era.                                                                                                                      | none                                                                                                                     |
| theme                 | غرض          | The purpose of a poem.                                                                                                                                                | genre (for theme)                                                                                                        |
| collection            | ديوان        | A curated anthology that a poem belongs to.                                                                                                                           | `diwan` (as a code name)                                                                                                 |
| muallaqa              | معلقة        | One of the famous pre-Islamic odes. The web keeps the word in `MUALLAQA_SEARCH_TITLES` and `muallaqaSearchTitle`, the SEO title override in `lib/seo/poem-page.ts`.   | none                                                                                                                     |
| feeling               | شعور         | A node of the Feelings Wheel. Verses express feelings.                                                                                                                | none                                                                                                                     |
| feelings wheel        | شجرة المشاعر | The Feelings Wheel (Geoffrey Roberts, 2015) that holds every feeling. The Arabic UI calls it a tree, because the page draws it as one. The message key is `wheel`.    | tree (in code)                                                                                                           |
| wheel name            |              | The English word of a feeling on the wheel.                                                                                                                           | `wheel_term`                                                                                                             |
| word ending           | نهاية الكلمة | The last 1 to 4 letters of corpus words, with the words that end with them.                                                                                           | words (as the API route), ending (alone)                                                                                 |
| word, base word       | كلمة         | A run of Arabic letters in a verse, and the form that its prefixed forms join ("Word ending" below).                                                                  | none                                                                                                                     |
| meaning               | معنى         | The translated meaning of one word on a word ending page.                                                                                                             | gloss, `word_glosses`                                                                                                    |
| use count             |              | How often a word appears in all verses. `final use count`: how often as the last word of a verse.                                                                     | `uses`, `final_uses`                                                                                                     |
| parent ending         |              | The ending one letter shorter.                                                                                                                                        | `parent`                                                                                                                 |
| diacritics            | تشكيل        | Arabic vowel marks (tashkeel). `has_diacritics` says a poem is vocalized.                                                                                             | tashkeel, harakat, vocalized                                                                                             |
| former slug           |              | A slug that a merged poem or poet had before. It answers `301`.                                                                                                       | alias, survivor, retired, absorbed                                                                                       |
| kept, merged          |              | In a merge, the row that stays and the row that is merged into it.                                                                                                    | keep, absorb, survivor                                                                                                   |
| hidden                | مخفي         | A poet, and their poems, that the site treats as absent.                                                                                                              | shown, not shown                                                                                                         |
| anonymous             | مجهول        | A poet whose name is not known.                                                                                                                                       | none                                                                                                                     |
| unknown               | غير معروف    | The real row for an unrecorded poet, meter, or era. Slug `ghayrmaruf`, constant `UNKNOWN_SLUG`.                                                                       | `UNKNOWN_TERM_SLUG`, `UNKNOWN_ENTITY_NAME`                                                                               |
| related poem          | قصيدة مشابهة | A poem that the related-poems list shows for another poem.                                                                                                            | poem relation, `related_id`                                                                                              |
| popularity            | شهرة         | How many people opened a poem. Counted in `viewer_count`.                                                                                                             | `viewers`                                                                                                                |
| preview               | مقتطف        | The first three parts of a poem, shown in lists.                                                                                                                      | `sample` (for the poem field)                                                                                            |
| snippet               |              | The text of a search result, with the query words marked.                                                                                                             | excerpt, highlight (for the text)                                                                                        |
| share text            | نص المشاركة  | One verse and the poet's name, for sharing.                                                                                                                           | excerpt, fragment, tweet                                                                                                 |
| genre, gender, nation |              | Schema-only poem and poet attributes. The app reads none of them.                                                                                                     | none                                                                                                                     |

### Classification

| Name     | Meaning                                                                                                                                                   | Replaces                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| taxonomy | One kind of classification: era, meter, rhyme, theme, collection, or poem type.                                                                           | `TermKind`, `Counted`, `PoemCounted`, `Kind`, classification, section |
| term     | One value of a taxonomy, such as `altawil`. Not a word of a search: that is a query word. A Tantivy term inside `crates/search` keeps the library's word. | `MeterRef`, `EraRef`, `ThemeRef`, `RhymeRef`, `PoemTypeRef`           |
| filter   | What a request narrows a list by. A filter parameter is singular and repeatable: `?meter=a&meter=b`.                                                      | facets (for inputs), `*Slugs`, `*_slugs`                              |
| facet    | The poem count for each filter value.                                                                                                                     | `FacetCounts`                                                         |
| stats    | A precomputed count table (`*_stats`) and its rows.                                                                                                       | stats for anything that is not a count                                |

### Technical

| Name                     | Meaning                                                                                                                                               | Replaces                                                         |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| slug                     | The public id in a URL. Ids never leave the database. Log fields that hold a slug end in `_slug`.                                                     | `poem_id` and `poet_id` for slugs                                |
| locale                   | The requested language code.                                                                                                                          | language, lang (except the HTML attribute), served               |
| translation              | The translated rows of one locale. `original` is the Arabic value it replaces.                                                                        | localize                                                         |
| published locale         | A locale that `GET /v1/locales` lists. The web serves its pages (`findPublishedLocales`, `listPublishedLocales`, `TRANSLATED_LOCALES`).               | translation locales                                              |
| page, cursor             | A page of a list, and the opaque token for the next or previous page.                                                                                 | slice, `next`, `prev` (as cursors)                               |
| previous poem, next poem | The poet's poem before and after this one.                                                                                                            | `prev`, `next` (as poems)                                        |
| response                 | The JSON wrapper of a list, a page, or one item, with its `data` field.                                                                               | envelope                                                         |
| search result            | One match of a search.                                                                                                                                | hit, result, card (as a data name; a UI component may be a card) |
| query word               | A word of the search text. The search marks it in a snippet, and a poem page marks it from the `#h=` fragment.                                        | search term, highlight term                                      |
| search section           | The part of a search response for poems or for poets.                                                                                                 | `types`                                                          |
| relevance tier           | One rung of the search ranking ladder (`tier::` in `apps/api/src/features/search/index/rules.rs`, `docs/search.md`).                                  | none                                                             |
| problem details          | The RFC 9457 error body.                                                                                                                              | problem, problem body, route problem                             |
| reader                   | A person who reads the website.                                                                                                                       | none                                                             |
| user                     | A person with an account.                                                                                                                             | viewer, profile, account (for the person)                        |
| visitor                  | A reader, as rate limits count them.                                                                                                                  | none                                                             |
| anonymous client         | An API caller with no key.                                                                                                                            | anon                                                             |
| API key                  | A key that a user creates. The keys that a deployment sets are static API keys.                                                                       | keys (alone)                                                     |
| plan                     | The set of request limits that a user's API keys share, from the `plans` table.                                                                       | tier (for a plan), `PlanView`                                    |
| rate limit               | The mechanism that refuses requests past a request limit. It names the `x-ratelimit-*` headers, the `rate_limit` module, and the `/rate-limits` page. | none                                                             |
| color scheme             | The light, dark, or system look that a reader picks. The UI label is "Appearance" (المظهر), and the stored key is `colorScheme`.                      | theme (for light and dark)                                       |
| request limit            | One rate limit with its unit: hourly, per second, or hourly for one IP address. The website calls them "usage limits" (حدود الاستخدام).                | requests, burst, ceiling (alone), quota                          |
| reading toolbar          | The poem page's controls for font size, verse spacing, and diacritics. They reset on every load. The English label of font size is "Text size".       | text size (in code), line spacing                                |
| short link               | An outbound redirect such as `/go/x`.                                                                                                                 | go (as a module)                                                 |
| website                  | The site at qafiyah.com: the Astro app in `apps/web` and its nginx. The Compose service is `web`. Say "the website's nginx" for its nginx.            | web app, web container, web nginx                                |
| gateway                  | The nginx service with the web application firewall in front of everything. It passes every request to the website.                                   | edge (for anything but Cloudflare)                               |
| snapshot                 | A versioned data set in R2.                                                                                                                           | snapshot (for a file writer or a state diff)                     |
| dump                     | A snapshot of the corpus database (`data/db/`), named `{sequence}_{DD}_{MM}_{YYYY}`. The sample is the committed 100-poem dump `0000_default`.        | database dump snapshot                                           |
| reindex                  | Write every document of the corpus into a new index directory.                                                                                        | rebuild                                                          |

## Poem

The poem is the core content entity. It has these fields:

- `title`
- `slug`: four mixed-case letters, for example `TnKK`
- `verses`: one entry for each verse, in order
- `verse_count`: the number of verses, so always the length of `verses`
- `preview`: the first three parts, for previews

A poem does **not** have its own era. Its era is its poet's era, and the database keeps a synchronized copy of it (see "Era" below).

Every poem has exactly one poet, meter, theme, rhyme, and poem type. The collection and genre are optional (see "Poem type" below).

A poem's content is its ordered verses (the `poem_verses` table, the `verses` field), one stored verse for each displayed line.

- A full verse separates its two parts with `*`.
- A verse with no `*` has one part: a free-verse line, the closing line of a stanza, or a part stored alone.
- The API returns each verse as an array of its `*`-separated parts. It never pairs a verse with the next one (`apps/api/src/features/poems/service.rs`, `parse_verses`).

For a عمودي poem, the `title` is its first hemistich, with these changes:

- Diacritics, tatweel, punctuation, digits, and non-standard letter forms are deleted. They are not replaced by a space.
- Runs of whitespace become one space.

This is a data rule that the dump process keeps. The application does not enforce it when it reads.

## Verse and part

A **verse** (بيت) is one stored line of a poem, of any poem type. A **part** (شطر) is one piece of a verse, split at `*`. In an `amudi` or `nabati` poem, a full verse has two parts, the classical hemistichs: the first starts the line, and the second completes it. Together, the two carry one metrical unit.

A poem's `verses` field holds one entry for each verse:

- two parts for a full verse
- one part for a single line
- more parts only where the source stored them that way

There is no separate "fragment" entity. The share text of the random poem is one stored verse that holds exactly two parts, plus the poet's name, with a maximum length for social sharing (`build_share_text`, `apps/api/src/features/poems/service.rs`). A poem with no such verse has no share text. So a share text is always a complete verse, never one part of it, and never parts of two.

## Poem type (نوع القصيدة, poem_type)

The poem type is the poem's **form**: how its lines are built. It is different from what the poem is about (Theme), and from the pattern it scans to (Meter). `poems.poem_type_id` is NOT NULL, and has one of three values:

| slug     | Arabic | what it is                                                                                                                          |
| -------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `amudi`  | عمودي  | Classical verse, built from verses of two hemistichs in one meter. Most of the catalog is this type.                                |
| `hurr`   | حر     | Free verse (شعر التفعيلة), prose poetry, and free colloquial verse. The lines have different lengths, and there is no single rhyme. |
| `nabati` | نبطي   | Nabati poetry: colloquial verse of the Arabian Peninsula, built from verses of two hemistichs like `amudi`.                         |

The difference between these types is structural, with one exception. `nabati` also names a region, so that readers can filter Nabati poetry (`docs/exceptions.md`). These rules decide the borderline cases:

- A strophic poem with a regular pattern, such as a muwashshah, a takhmis, or a mawwal, is `amudi`. A Gulf song with regular sections is `nabati`.
- Colloquial verse from outside the Arabian Peninsula, such as zajal, is `amudi` when its lines are regular. Free colloquial verse from any region is `hurr`.
- A poem with any free section is `hurr`.

`poem_type` has no listing page on the website. These parts use it:

- The API lists it with counts (`GET /v1/poem-types`, from `poem_type_stats`).
- Search filters poems by it (`poemType`).
- The poem detail endpoint returns it as `poemType` (`{ name, slug }`).
- The poem page on the website reads it for the layout.
  - An `amudi` or `nabati` poem shows each two-part entry as two offset lines. The sadr is against the right, and the ajuz is against the left, of a column sized in `em`.
  - A single line, a longer entry, and every entry of a `hurr` poem stay centered, with their parts one above the other.
  - Free verse (`hurr`), and any poem whose entries are all single lines, has spacing line by line, not verse by verse.

### Schema-only attributes

Nothing in `apps/api`, `apps/web`, or `apps/search-indexer` reads these columns. This is different from meter, rhyme, theme, era, and collection, which all have their own pages and counts. Each can be null, except the two booleans:

- `poems.genre_id` (`genres`): `shir` شعر, `khatira` خاطرة.
- `poets.gender_id` (`genders`) and `poets.nation_id` (`nations`).
- `poets.birth_ce`, `death_ce`, `birth_ah`, and `death_ah`. `scripts/corpus/translate-poets.ts` reads `death_ce` for its prompt only. The English name of a poet is in `poet_translations` (`docs/i18n.md`). The old `poets.name_en` column is gone since dump 0052.
- `poems.has_disputed_attribution` and `poets.has_disputed_attribution`: the attribution of the poem, or of the poet's poems, is disputed. It replaces the old `flags` value `disputed_attribution` (dump 0052). False by default. `merge_poem` and `merge_poet` keep it true when either row has it.

So a change to them has no visible effect on the site today, and needs no reindex. This is a fact about the application as it is now, not a promise.

## Poet

A poet has these fields:

- `name` and `slug`
- an optional `nickname` and `biography`
- one `era`. Poems do not carry their own era.
- `poem_count`, which is computed in advance
- `has_avatar`: whether an image exists for the poet. R2 serves it (see `data/avatars/README.md`).
- `is_anonymous` (see "The unknown value" below)
- `is_hidden` (see "Hidden poets" below)

`nickname` holds any other name that the poet is known by: a kunya (أبو سعيد), a laqab (سراج الهند), or a shuhra (الحياوي). No column says which kind it is. About a fifth of poets have one.

- A nickname that repeats the `name` exactly adds no information, so it is stored as NULL.
- A nickname that is a _part_ of the name is still stored. An example is الحياوي for عبد الحسين الحياوي. This is true for 1,353 poets in the 0039 snapshot.
- The website shows a nickname only when the name does not contain it (`findAdditionalNickname`, `apps/web/src/lib/seo/poets-page.ts`).

## Meter (بحر, bahr)

The meter is the metrical pattern of a poem. Classical Arabic poetry is quantitative: it is built from fixed patterns of syllable weight. An example is the slug `altawil` for الطويل. Meters apply to poems and to poets, and a meter page shows both counts (`apps/api/src/features/taxonomies/types.rs`).

## Rhyme (قافية, qafiyah)

The rhyme is classified by the **rhyme letter** (حرف الروي). This is the consonant that every verse of the poem ends on. An example is the slug `meem` for م.

The rhyme taxonomy of the catalog covers the whole Arabic alphabet. The rhyme pages are ordered by `id`, roughly from hamza to ya. The project's name also comes from here: قافية (qafiyah) is the Arabic word for a poem's rhyme.

## Era (عصر, asr)

An era is a period of time, for example pre-Islamic (جاهلي), Islamic, Umayyad, or Abbasid. Eras have a `sort_order`, so era lists show the real chronological order, not the alphabetical order.

The era is an attribute of the **poet**. Every poem gets its era from its poet.

- `poems.era_id` is a copy of the poet's era, for filters.
- The composite foreign key `(poet_id, era_id) REFERENCES poets (id, era_id) ON UPDATE CASCADE` keeps the copy equal to the poet's era. So a poem cannot hold another era, and a change to a poet's era moves their poems with it.
- The poems list filters on that copy through `(era_id, id)`, like every other filter.

## Theme (غرض, gharad)

The theme is the poem's purpose. An example is `alnasib` (النسيب), the love prelude that classical Arabic poems often start with. Themes apply only to poems. Poets do not have a theme.

## Collection (ديوان, diwan)

A collection is a published, curated anthology that a poem belongs to. It can be a diwan, or one of the classical foundational compilations. `apps/web/src/lib/seo/taxonomy-page-config.ts` describes this taxonomy as "دواوين وأمهات الكتب" (diwans and foundational anthologies). Like themes, collections apply only to poems. Search matches the collection name, so `المعلقات` lists the Mu'allaqat (`docs/search.md`, "Named collections").

## Feeling (شعور)

A feeling is a node of the Feelings Wheel in Arabic, named by a verbal noun with its article, such as `alhuzn` (الحزن). Every feeling has a parent, except the seven core feelings. A verse can express up to three feelings (`docs/feelings.md`). Feelings apply only to verses of eras 1 to 5.

## The "unknown" value

Poet, meter, and era each have a real row for **unknown** (`غير معروف`), not a foreign key that can be null. A poem or a poet goes there when the classical sources do not record that attribute.

Theme and rhyme have no such row:

- Every poem has a rhyme letter.
- `المتفرقات` (miscellany) is an ordinary theme, and most of the corpus is in it.

Collection is simply optional (`poems.collection_id` can be null).

The slug of the unknown meter and the unknown era is `ghayrmaruf`. Poet slugs are always four random letters. So a test for `poets.slug = 'ghayrmaruf'` matches nothing, and gives no error. The website finds the unknown rows of meter and era by that slug (`UNKNOWN_SLUG`, `apps/web/src/lib/seo/known-term-name.ts`).

Poets do not have a single unknown row. They have one anonymous poet for each era:

- `غير معروف` (`JJHE`) holds the anonymous poems whose era is also unknown.
- `مجهول (عباسي)` and the similar rows hold the anonymous poems whose era is known. So each poem keeps its era.
- All of them have `poets.is_anonymous` set. The API sends it as `poet.isAnonymous`. Code checks this flag, never a poet's name or slug.
- The website removes the anonymous poets from the "top N" attribution lists on purpose. When it needs a representative sample, it picks the first poem whose poet is not anonymous. So the site never shows an anonymous poet's name as if it were a real byline (`apps/web/src/lib/seo/taxonomy-page-config.ts`, `apps/web/src/lib/seo/meta-text.ts`).

The poem type has no unknown value. A poem that fails a structural validation pass keeps its type, and goes to review. A poem too short or too irregular to test keeps its type too, because there is no evidence against it.

## Related poems

Each poem has a list of up to 10 related poems, computed in advance (the `related_poems` table: `poem_id`, `related_poem_id`, `rank`). `refresh_related_poems()` refreshes it before every dump (see `data/db/MAINTAINERS_GUIDE.md`).

The generator takes its candidates from a pool (`tmp_pool` in `scripts/db/sql/refresh-related-poems.sql`). A poem is in the pool only if it meets all of these conditions:

- It is a primary عمودي (`amudi`) poem.
- Its meter is known.
- Its poet is not anonymous.
- Its era is in the pool: from jahili to mamluki.

A pool poem gets only pool poems: up to 2 by its poet, its era, its theme, its meter, and its rhyme, and then more from its era.

A poem outside the pool (an Ottoman, modern, contemporary, or unknown-era poem, or one that is not amudi) also gets primary poems of named poets outside the pool:

- up to 2 by its own poet, ranked with the poet group
- poems of its own era, ranked with the era group, unless its era is unknown
- the pool poems that share its theme, meter, or rhyme, as before

Every list then fills its last slots with pool poems picked by a seeded hash, so every visible poem gets 10, and the list stays the same from one dump to the next.

## Random poem

`GET /v1/poems/random` (the random poem button on the site) picks a poet first, then one of the poet's poems. So every eligible poet has the same chance, whatever the number of their poems.

A poem is eligible when it meets all of these conditions:

- It is a primary, and it is not hidden.
- Its poet is named (not anonymous), and is of the jahili, islami, umawi, or abbasi era.
- It is عمودي, with at least four verses.
- Its meter is known.
- It has diacritics (`has_diacritics`, see "Diacritics").
- It has at least one stored verse with exactly two parts, so it has a share text.

`refresh_random_poem_pool()` (`scripts/db/sql/random-poem.sql`) computes the eligible set in advance, into `random_poem_pool` (`poet_rank`, `poem_id`). It runs on every restore. So a request is two index lookups (a random `poet_rank`, then a random poem of that poet), not a filter over the corpus.

`?option=shareText` then takes one verse of the poem. It tries up to five poems, until the verse and the poet's name fit in 280 characters. `pick_random_poem()` returns the poem's verses under the key `verses`.

The pool is only as current as its last refresh.

- When a poem is deleted, the delete cascades out of the pool. So a manual edit between refreshes can leave a `poet_rank` with no poems. An example is a `merge_poem` that merges away the only eligible poem of a poet. A request that lands on that rank fails until the next refresh.
- Hiding a poet in place also leaves their poems in the pool.
- Production never sees either problem, because data changes reach it only through a dump, and every restore fills the pool again.

After such an edit on a running database, run `SELECT public.refresh_random_poem_pool();`.

## Popularity

`poem_popularity` (`poem_id`, `viewer_count`) holds how many people opened each poem's page, from PostHog page views. It counts distinct people, not views, so one reader who reloads a page counts once. Bots and other hosts do not count. A poem nobody opened has no row.

- `bun run corpus:pull-popularity` reads the last 365 days from PostHog (the site stopped sending to PostHog in version 39, see `docs/analytics.md`) (`POSTHOG_PERSONAL_API_KEY`, dev secrets only). It writes `reports/corpus/popularity/poem-popularity.sql`: one transaction that replaces every row. A page under a former slug counts for the poem it now redirects to (`poem_former_slugs`). It keeps the rows in `poem-popularity.json` and stops when a page reaches 50 viewers and more than ten times its last count. Check those pages in PostHog, then run it again with `--accept-jumps`.
- Run it by hand now and then, apply the file to the dev database, and ship it in the next dump (the `local-db-edit` skill). It is not a scheduled job.
- A deleted poem takes its row with it. A merge gives the kept poem the merged poem's views at the next pull, through its former slug.
- Search uses `viewer_count` to order poems that match a query equally well (`docs/search.md`, "Popularity").

## Word ending

A word ending page (`/words/{slug}`) lists the corpus words that end with the same 1 to 4 letters, for a reader who looks for "words that end with" those letters. "Rhyme" stays the name of the rhyme taxonomy (`/rhymes`); this feature never uses it.

- **Word:** a run of Arabic letters in a verse of a poem that is not hidden. `count_verse_words()` (`scripts/db/sql/word-endings.sql`) splits each verse at `*`, removes diacritics, Quranic marks, and tatweel, maps Persian yeh to ي, keheh to ك, and alef wasla to ا, and splits on every other character. A hidden poem does not count.
- **Base word:** `bun run corpus:list-words` joins each prefixed form to its base word (`scripts/corpus/word-bases.ts`). It strips و ف ب ك ل and the article forms (ال، لل، وال، بال، and so on), longest first, while the rest has 3 letters or more and is itself a corpus word with 2 uses or more.
  - والقلب and بالقلب join القلب, and then قلب.
  - A guard keeps a word whose letters are a stem in the Hunspell dictionary (`crates/search/hunspell/ar/ar.dic`): كتاب, بلد, and فقد stay whole.
  - The article guard keeps الله, اللهم, the relative pronouns, and dictionary words that start with الت (التقى).
  - The rule is wrong on about 1 or 2 merges in 100. Known errors: لوائه joins ائه and بطرس joins طرس, while وتارة and وصلاة stay apart. Hamza spellings stay apart too (أحلام and احلام).
- **Ending:** the last 1 to 4 letters of a word, as spelled. ة and ه, ى and ي, and the hamza forms stay distinct. A word is longer than its ending, so a two-letter word shows only on its one-letter page.
- **`use_count` and `final_use_count`:** how often the word and its prefixed forms appear in all verses, and how often as the last word of a verse. A page ranks its words by `final_use_count`, then `use_count`, then the word.
- **Thresholds:** a word needs 3 uses (`MIN_WORD_USE_COUNT` in `scripts/corpus/list-words.ts`), and a page needs 10 words (`min_ending_words` in `refresh_word_endings()`). On dump 0049 that gives 292,622 words and 10,316 pages.
- **Tables:**
  - `words (word, use_count, final_use_count)`: the merged list that the job writes. The API does not read it.
  - `word_ending_slugs (ending, slug)`: the permanent slug of each ending. The refresh only adds rows, so a URL never moves to another ending.
  - `word_endings (ending, slug, parent_ending, word_count)` and `word_ending_words (ending, rank, word, use_count, final_use_count)`: the pages that exist now, and their ranked words. `refresh_word_endings()` rebuilds both from `words`. An ending that falls below 10 words loses its page, and its slug answers 404.
- **Refresh:** run `bun run corpus:list-words` (about a minute), apply `reports/corpus/words/words.sql` to the dev database, and ship the tables in the next dump (the `local-db-edit` skill). Run it only on a database that holds the newest dump, because it mints the slugs. A restore never runs the refresh.

## Translation

A translation is a set of rows in the translation tables (`poet_translations`, `poem_translations`, and the others that end in `_translations`, and `word_meanings`) for one locale. The Arabic text stays the original, and the translated page links back to it. A published locale translates every poem, poet, and term that is not hidden. A word ending keeps its Arabic words, and a translation adds a label, a description, and an optional meaning for each word. The search index holds the English text of poems and poets next to the Arabic (`docs/search.md`). The rules for when a page exists are in `docs/i18n.md`.

## Diacritics (تشكيل, tashkeel)

`poems.has_diacritics` says that a poem has diacritics. It is true when the poem's verses hold at least 0.3 diacritics (U+064B to U+0652) for each Arabic letter (U+0621 to U+064A). A poem with diacritics on selected words measures about 0.4, and one with diacritics on every letter about 0.8.

`refresh_poem_diacritics()` (`scripts/db/sql/poem-diacritics.sql`) sets it when a dump is made. A restore keeps the stored values. After a manual edit of verses, run `SELECT public.refresh_poem_diacritics();`.

## Merged poems and former slugs

When two rows hold the same poem by the same poet, one row is kept, and `merge_poem(kept, merged)` merges the other into it (`scripts/db/sql/merge-poem.sql`):

- The kept poem keeps its own text.
- From the merged copy, it fills an unknown meter or theme, and an empty collection or genre.
- The merged row is deleted with its translations. The kept poem keeps its own translations. A translation is never moved, because an excerpt's translation does not fit the full poem.
- The merged slug becomes a former slug, a row in `poem_former_slugs`. So `GET /v1/poems/<former slug>` answers `301` to the kept poem, and the website redirects the page the same way.

Former slugs always point at a live poem. A later merge of a kept poem points its former slugs again, and a new poem never gets a former slug.

`merge_poem` refuses two different poets, because that is a question of attribution, not a duplicate. The excerpt merge of issue #277 crossed poets once, by moving each poem to the winning poet first (`docs/exceptions.md`).

The rules for the kept poem are these, in order:

1. A poem in a collection (the curated Mu'allaqat) is always kept, and is always the primary.
2. Otherwise, the longest text is kept.
3. Then the text with the most diacritics.
4. Then the poem with the most known fields.
5. Then the lowest id.

## Merged poets and re-attribution

`reattribute_poem(poem, poet)` (`scripts/db/sql/merge-poet.sql`) moves a poem to another poet. It moves a primary together with its variants, and gives them the era of the new poet. A variant never moves alone.

When two poet rows are one person, `merge_poet(kept, merged)` does these steps:

1. It moves all of the merged poet's poems.
2. It fills the kept poet's empty fields (and an unknown era) from the merged poet.
3. It deletes the merged poet with its translations, and records its slug as a former slug in `poet_former_slugs`. So `GET /v1/poets/<former slug>` answers `301` to the kept poet, and the website redirects the page, with its query string.

It refuses these merges:

- anonymous poets
- a pair with two different known eras
- a merged poet that holds the avatar, because avatars are stored under the slug

A named poet wins over an anonymous one. If a named poet has a poem, the anonymous copy of that poem moves to that poet. Then it is merged, or linked as a variant, like any duplicate by the same poet. A poem that the sources attribute to two poets stays under both.

## Hidden poets

For the site, a poet with `poets.is_hidden` set does not exist:

- The poet and every one of their poems answer 404.
- Their old slugs stop redirecting.
- They are not in any list, search result, sitemap, random poem, related-poems list, or taxonomy count.

The rows stay in the database, so unhiding the poet brings everything back. Hiding is an editorial choice, and it is also the answer to a removal request: the poet is hidden, never deleted.

A hidden poet's avatar stays in R2, so `cdn.qafiyah.com/poets/<slug>/avatar.webp` still answers 200. This is deliberate. No page links to it, the slug is random, and unhiding the poet needs no new upload. `data/avatars/README.md` says how to delete an avatar when a poet leaves the database.

`poems.is_hidden` is a copy of the poet's flag. The composite foreign key `(poet_id, is_hidden) REFERENCES poets (id, is_hidden) ON UPDATE CASCADE` keeps it equal, the same arrangement as `era_id`.

- So `UPDATE poets SET is_hidden = true WHERE slug = '<slug>'` hides the poems in the same statement.
- The partial indexes on primaries only (`variant_of_id IS NULL AND NOT is_hidden`) keep the list queries index-only.
- `reattribute_poem` gives a moved poem the flag of its new poet.
- `merge_poet` refuses to merge a hidden poet with one that is not hidden.

A change takes effect on the site with the next dump. The snapshot steps refresh the counts and the related poems, and the reseed reindexes search.

## Variant (رواية, riwaya)

A poem often comes down in more than one variant. A word differs, a verse is missing or added, or the verses come in another order. The corpus keeps each variant as its own row, and links them:

- The primary (`variant_of_id` is NULL) is the variant that the site shows as the main one.
- Every other variant has a `variant_of_id` that points at the primary. The primary is always a poem of the same poet.

A variant can name its variant source (the column `variant_source`, the API field `variantSource`): who narrated it, edited it, or vocalized it. It is free text, and NULL when it is not known.

These show primaries only: lists, counts (live and `*_stats`), the sitemap, search browsing, the random poem, and related poems. The facet indexes are partial on `variant_of_id IS NULL`, so the list keeps its index-only scans.

A text search matches every variant, but shows each poem once. It shows the variant that matches best, and prefers the primary (see `docs/search.md`).

A variant keeps its own page and URL, and names its primary poem (the API field `variantOf`). Its canonical URL is the URL of the primary poem. Every poem lists its other variants (the API field `variants`).

The Mu'allaqat, which classical sources carry in several variants, are the model case for more variants later. Seven of them have Faisal Al-Mansour's vocalized edition of al-Anbari's variant as their primary (dump 0040). Their older primaries became variants. The primaries kept their URLs, so the old texts moved to new URLs (`corpus:promote-variant`).

A merge of a poem that has variants moves them to the kept poem (`merge_poem`).

## Taxonomy counts

The `*_stats` relations hold the poem and poet counts for each term, which the listing pages show:

- `poet_stats`, `meter_stats`, `rhyme_stats`, `era_stats`, `theme_stats`, `collection_stats`, `poem_type_stats`
- the schema-only `genre_stats`, `nation_stats`, `gender_stats`
- `feeling_stats`, the verse count of each feeling and every feeling below it, with each verse counted once. The same refresh ranks those verses in `feeling_branch_verses` (`docs/feelings.md`).

They are **tables**, not views. As views, they counted the whole `poems` table again on every request, which took hundreds of milliseconds for each taxonomy index page.

`refresh_taxonomy_stats()` (`scripts/db/sql/refresh-taxonomy-stats.sql`) rebuilds them in about 3 seconds for the full corpus. It runs with `refresh_related_poems()` before every dump, and again on restore in `scripts/db/init.sh`. Until it runs, any change to a poem's or a poet's taxonomy leaves the tables out of date.

`GET /v1/poems` also reads its total from these tables when the filter is a single term (one value of one filter). So an out-of-date table also makes the pagination of that list wrong.
