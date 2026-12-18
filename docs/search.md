# Search

This doc explains how full-text search works, and what the code does to Arabic text on the way in and out. For the domain terms used here (poem, poet, part, verse), see `docs/domain.md`. For the module layout, see `apps/api/AGENTS.md`. "Reindex" is the one word for a full rebuild of both indexes.

There are **no explanatory comments in `apps/api/src/features/search/index/`**. The constant names carry the intent, and this doc is the missing commentary.

Search runs on Tantivy, inside the API. Until version 34 it ran on Elasticsearch, and the rules below were made there. So this doc names them in Elasticsearch's terms: char filters, analyzers, query clauses, and highlight settings. `crates/search` runs the same analysis from `analysis.json`, which keeps Elasticsearch's format, and `apps/api/src/features/search/index/` builds the same queries and snippets. The guards in `apps/api/tests/db/search.rs` hold it to these rules.

## Pipeline

`apps/search-indexer` does these steps:

1. It reads Postgres. A poem's content is its verses joined by a newline. Each full verse keeps the `*` between its two parts.
2. It maps each poem and poet to a document.
3. It writes them into the index directory of the current index hash (`poems-<hash>`, `poets-<hash>`), and commits once, at the end.
4. It merges the index to a single segment. Nothing writes to the index again until the next reindex.

A search sees the old documents until the commit, so a reindex has no visible effect on it before it is done. Poems and poets are **separate indices**.

The poems index holds every poem that is not hidden: the primaries and their variants (see `docs/domain.md`). Each document has `primary_id` (the id of its primary, or its own id for a primary) and `is_primary`.

- A ranked or exact poem search matches every variant, and collapses the results on `primary_id`. So each poem appears once, as its variant with the best score. A verse that exists only in a variant still finds the poem.
- The score of a variant counts half (`VARIANT_WEIGHT`). So the primary represents its poem, unless a variant matches at least twice as well. Without this, the shorter variant would usually win on length alone.
- The result links to the page of that variant.
- Totals count poems, not variants. They count the groups of the collapse on `primary_id`, up to 10,000 (`MAX_SEARCH_RESULT_COUNT`). A total at that cap is a minimum, not a count. The website shows it as `أكثر من ١٠٬٠٠٠` (more than 10,000).
- Browsing with no text lists only primaries (`is_primary: true`).

The live index must have every field that the API reads, such as `primary_id` for the collapse. The name of each index directory holds the index hash: a hash of its schema, `analysis.json`, the stopwords, and `INDEX_VERSION` (`crates/search/src/schema.rs`). The indexer reindexes when it is forced, or when a directory of the current hash is missing or empty. A deploy installs the prebuilt index of the current dump before it rolls the API, so a new API never opens an index that is older than its schema. Production never reindexes: a deploy or a reseed stops when the bucket has no prebuilt index for the build and the dump (`data/index/README.md`).

A new index hash gives a new directory, so the old API keeps its own index during the rollout. The code that builds documents and analyzes text is not in the hash, so a rename or a reformat there does not force a reindex. A test in `schema.rs` keeps a checksum of that code and of the Hunspell dictionary, and fails when they change. Then add 1 to `INDEX_VERSION` if the change can change what the index holds, and update the checksum either way. A change to how the indexer fills a field in `apps/search-indexer`, which the test does not cover, also needs `INDEX_VERSION` raised, or `bun run reindex:prod`.

## Arabic text handling

There are two layers, and the split is important: **what is searched is not what is displayed.**

### In Rust, at index time

`title` (poems) and `name` (poets) are indexed without diacritics (U+0610-061A, U+064B-065F, U+06D6-06ED, and the tatweel U+0640). The original text, with its diacritics, is kept in the `stored` field, as `title` and `name` of `StoredPoem` and `StoredPoet`. A poem also carries its poet's name, as `poet_name` (without diacritics, with a `poet_name_stemmed` field) and as the stored `poet_name`. The search matches `poet_name` together with the content, so a reader can type the poet beside the words of a line (see "Relevance"). API responses use the stored text. So a reader sees the original with its diacritics, while the match uses the stripped form.

Every value that the API only shows lives only in the `stored` field, which is `STORED` and neither indexed nor `FAST`. These values are the original text, `era_name`, `meter_name`, `slug`, `poet_has_avatar`, and `poet_is_anonymous`. They cannot be searched or sorted, so a reindex spends nothing on them.
`content` is **not** stripped in Rust, on purpose. It relies fully on the analyzer below. `name_sort` is a fully folded keyword, used only to break ties alphabetically when browsing.

### In the analysis

One shared char filter, `arabic_letter_folding`, normalizes the letter variants that make Arabic search difficult:

- `أ إ آ ٱ` become `ا`, `ى` becomes `ي`, `ة` becomes `ه`, `ؤ` becomes `و`, and `ئ` becomes `ي`.
- The Persian `ی` becomes `ي`, and `ک` becomes `ك`.
- The Urdu and Kurdish letters `ھ`, `ہ`, `ە`, and `ۃ` become `ه`, and `ے` becomes `ي`. Keyboards for those languages type them where an Arabic keyboard types `ه` and `ي`, and they look the same on screen. No poem holds them, so before this `هذا` typed with `ھ` found nothing.
- It deletes `ء`, the tatweel `ـ`, and the dagger alef.

So a search for `احمد` finds `أحمد`, and a search for `الرحمن` finds `الرحمٰن`.

It also deletes the invisible format characters that pasted text carries: zero-width spaces and joiners, direction marks, the byte order mark, and the soft hyphen. The tokenizer drops them at the edge of a word, but inside a word they split it or stay in the token.

A second char filter, `other_diacritics_and_bidi_removal`, runs in every analyzer and in the `arabic_exact` normalizer, right after the folding. It deletes what neither the folding nor Lucene's `arabic_normalization` removes:

- the marks U+0610 to U+061A
- U+0653 to U+065F (maddah, hamza above and below, and the rest of that block)
- U+06D6 to U+06ED (Quranic annotation)
- the bidi embedding, override, and isolate controls (U+202A to U+202E, U+2066 to U+2069)

Rust already strips the marks (but not the bidi controls) from titles and names. Content keeps them for display, so the analyzer must remove them. Without this filter, about 480 poems held words like `الْحٓرُّ`. They were indexed as `الحٓر`, and never matched `الحر`.

Two analyzers build on it, both with the `standard` tokenizer:

| Analyzer            | Filters                                                           | Used by                               |
| ------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `arabic_normalized` | `lowercase`, `decimal_digit` (٠-٩ to 0-9), `arabic_normalization` | default for `title`, `content`, names |
| `arabic_stemmed`    | the above plus `_arabic_` stopwords and the Arabic stemmer        | the stemmed fields                    |

On the poems index, `arabic_stemmed` also looks each word up in an Arabic dictionary (see "Attached particles and pronouns" below).

### Attached particles and pronouns

Lucene's Arabic stemmer strips `ال`, `وال`, `بال`, `كال`, `فال`, `لل`, and `و`, and a few suffixes. It keeps the other attached particles (`ب`, `ل`, `ف`, `ك`) and the pronoun suffixes (`هم`, `كم`, `نا`). So `بقلوبهم` matched only poems with that exact word (70 poems), and never `القلوب`.

The poems index's `arabic_stemmed` analyzer runs the `hunspell` token filter (`arabic_dictionary_stems`, `TokenFilter::Dictionary` in `crates/search/src/analysis.rs`) with the Ayaspell dictionary, before the light stemmer:

1. The char filter `arabic_letter_variants` replaces `arabic_letter_folding`. It maps the Persian letters and alef wasla and deletes the invisible characters, but keeps the hamza forms, `ى`, and `ة`, because the dictionary spells words with them.
2. `arabic_dictionary_stems` gives each word's longest stem (`longest_only`). A word that is not in the dictionary, such as a name or a rare classical word, passes unchanged.
3. `arabic_normalization` and three `pattern_replace` filters then fold the letters, as `arabic_letter_folding` does elsewhere (`ؤ` to `و`, `ئ` to `ي`, and `ء` deleted).
4. `conjunction_function_words` (a `stemmer_override`) maps 16 function words that carry an attached `و` or `ف` to the bare word: `ولو` and `فلو` to `لو`, `ولا` and `فلا` to `لا`, `وقد` to `قد`, and so on.
5. The stopwords and the light stemmer follow, then `remove_duplicates`.

Lucene's stemmer strips the `و` only from a word of four letters or more. So the stored line `ولو كان سهما واحدا` kept `ولو`, while the search `لو كان سهما واحدا` gave `لو`, and the poem ranked 19th under poems that held other words. Step 4 fixes this for a closed list only. The list leaves out `فقد` ("loss") and `وله` ("love-madness"), which are words of their own, and the words that the stop filter drops anyway after the mapping.

So `بقلوبهم`, `فقلبي`, and `وديارنا` reach `قلوب`, `قلب`, and `ديار`. On the full corpus, this made the index no larger. It is the costliest step of indexing: on one Elasticsearch CPU, it takes about 75% of the indexing time (#462). The ranking test set and the poet name checks did not change. The normalized tiers still rank the word as typed first.

The dictionary lives in `crates/search/hunspell/ar/` with its license (GPL 2.0, LGPL 2.1, or MPL 1.1). The API and indexer images copy it in, and `SEARCH_DICTIONARY_DIR` points at it. Neither starts without it.

### Particles typed with or without a space

Many writers join `يا`, `لا`, and `ما` to the next word: `يارب`, `لاتحسب`, `مازال`. The poems do it too: `يارب` is in 1,043 poems and `يا رب` in 5,722, `مازال` in 1,588 and `ما زال` in 4,577. The tokenizer makes one word of the joined form. So `يارب` listed only the poems that join it, and never Abu Nuwas's `يا رب إن عظمت ذنوبي كثرة`. And `ما زال يحلف لي` did not find the poem that writes `مازال يحلف لي`.

Two `pattern_replace` char filters change the spacing:

- `joined_particle_split` puts a space after `يا`, `لا`, or `ما` at the start of a word, when two letters or more follow.
- `spaced_particle_join` deletes the space between one of these words and a next word of two letters or more.

They run in two places:

- `joined_particle_split` is in the `arabic_exact` normalizer, on the stored value and on the query. So the titles `يارب` and `يا رب` are one keyword value.
- Each is in an analyzer of its own, `arabic_particles_split` and `arabic_particles_joined`. No field uses them at index time. A ranked poem search passes each as the `analyzer` of one more phrase clause (see "Relevance").

The index keeps each poem's own spelling. Real words start with these letters too (`ياسمين`, `مالك`, `لامع`). So the respaced form is never the only form: the query is always matched as typed as well, and a respaced form must match as a phrase. `ياسمين` respaced as `يا سمين` matches only a text that holds those two words in a row.

A respaced form scores half of the typed one (`RESPACED_SHARE`): the phrase tier at half its boost, and a title that starts with the respaced form at half of `TITLE_START`. So a word that is also a name keeps its own titles first: `ياسر` lists the title `ياسر شاعر غدا في دهره` above the titles that open with `يا سر`. At an equal score, four `يا سر` titles came first. Popularity is at most 3 times, so a well-read poem in the other spelling still reaches the first page: `يارب` lists `يا رب إن عظمت ذنوبي كثرة` 7th.

Measured on the full corpus:

- `ياليل الصب` and `ياظبية البان` now list al-Husri's and al-Sharif al-Radi's poems first. Before, neither was in the top 10.
- Of 40 poems whose title joins a particle, searched by their first six words typed apart, 22 came first before and 40 after. Five were not in the top 40 before.
- On a warm benchmark of the test set and 100 poet names, with the word pairs below, searches of one or two words took a median of under 1 ms more, and longer searches 1 to 5 ms more.

Each text is indexed in one field for each analyzer:

- `title` also has `title_exact` (whole value), `title_stemmed`, `title_hamza_kept`, and `title_hamza_spelled`.
- `content` also has `content_stemmed`, `content_hamza_kept`, and `content_hamza_spelled`, never an exact field.
- `poet_name` also has `poet_name_stemmed`, `poet_name_name_normalized`, and `poet_name_compact` (whole value). `poet_name_name_normalized` uses `arabic_name_normalized`, the only name analyzer on the poems index, and never runs on poem text.
- `collection_name` also has `collection_name_stemmed`.
- On the poets index, `name` also has `name_exact`, `name_compact`, `name_stemmed`, and `name_autocomplete`, and `nickname` also has `nickname_stemmed` and `nickname_autocomplete`.

`crates/search/src/schema.rs` fixes both schemas, so a document holds no other field. Index fields and stored keys are `snake_case`.

The deletion of the standalone `ء` makes different words identical on every analyzed field: `ماء` and `ما`, `سماء` and `سما`. This helps recall, because poets drop the hamza for meter, but it blurs ranking. So there is a second folding char filter, `arabic_letter_folding_keep_hamza`. It has the same rules, without the deletion of `ء`, and a schema test keeps the two lists the same. It feeds the `arabic_hamza_kept` analyzer behind the `title_hamza_kept` and `content_hamza_kept` fields, and the `arabic_exact` normalizer.

The folding of the hamza carriers also makes different words identical: `الأم` (the mother), `إلام` (until when), and `آلام` (pains) all fold to `الام`, and `سأل` (asked) folds to `سال` (flowed). So a third char filter, `arabic_letter_folding_keep_hamza_forms`, has the rules of `arabic_letter_folding_keep_hamza` without the five rules that fold `أ`, `إ`, `آ`, `ؤ`, and `ئ`, and a schema test keeps the two lists in step. It feeds the `arabic_hamza_spelled` analyzer, which also deletes the diacritics (`core_diacritics_removal`) but runs no `arabic_normalization`, behind the `title_hamza_spelled` and `content_hamza_spelled` fields. Only the typed hamza function reads them, so they index no offsets.

The exact fields (`title_exact`, `name_exact`) use that `arabic_exact` normalizer. It applies the folding that keeps hamza and the same token filters as `arabic_normalized`, to the whole value.

- The API runs the query through the same normalizer before it looks up an exact field. So an exact title match ignores the hamza forms on a carrier and the diacritics (`امي` matches the title `أمي`), with no change to the query code.
- `ماء` and `ما` stay different.
- `على` and `علي` still match each other, through the fold of the alef maqsura.

Two more char filters, `punctuation_as_space` and `trimmed_spaces`, change punctuation to a space, then join and trim the spaces. So `يا قلب ؟`, `يا قلب؟`, and `(يا قلب)` all equal the title `يا قلب`. No indexed title holds punctuation. So without these filters, a query with any punctuation never reached the exact tier.

### Poet names

`name` and `nickname` on the poets index use their own analyzers: `arabic_name_normalized`, `arabic_name_stemmed`, and `arabic_name_autocomplete`. They have the same folding and filters, plus two steps that apply only to names.

`arabic_name_autocomplete` adds an `edge_ngram` of 2 to 20 letters (`edge_ngram_2_to_20`), only at index time. Its `search_analyzer` is `arabic_name_normalized`, so the query itself is never cut into ngrams.

`name_synonyms` is a closed synonym list:

- the case forms of the five nouns that grammar inflects by letters: `ابو`/`ابي`/`ابا`, `اخو`/`اخي`/`اخا`, `ذو`/`ذي`/`ذا`
- the three spellings of `امرؤ`
- `ابن` and `بن`

`name_compound_split` writes `عبدالله`, `ابوالطيب`, and `ابوبكر` as two words, in the stored name and in the query:

- `ابو` splits from any next run of two letters or more. So `ابوه` ("his father") stays one word.
- `عبد` splits only from `ال`, because `عبده` and `عبدون` are names of their own.

Poem text never goes through either step. So `أبي` in a verse still means "my father".

`name_compact` is a whole-value field with the `arabic_compact` normalizer. It folds the name as `arabic_exact` does, then deletes every space. So `احمدبخيت` and `أحمد بخيت` give the same value. The poet query matches it in the recall gate and at the exact-name boost. The split above covers only `ابو` and `عبد ال`, and people also type whole names joined, such as `احمدبخيت`, which found nothing before. A term on the whole value never matches part of a name.

## Relevance

Membership and ranking are decided separately. This is the most important thing to understand here.

**A filter controls recall.** A document is in the result set if one of these is true:

- It matches the stemmed fields with `minimum_should_match: "2<75%"`. A query of one or two terms must match every term. With more terms, it must match 75%, rounded down. So three terms need two, and four need three.
- It matches every term on the normalized field.
- It belongs to a collection that the query names (see "Named collections" below).
- It holds the query as a phrase once a particle is split from its word or joined to it (see "Particles typed with or without a space").
- It holds all but two of the query's word pairs, for a query of six words or more (see `WORD_PAIR` below).

A word typed more than once counts once in these clauses, and in the fuzzy word clauses: `من من قلب` needs the same terms as `من قلب`. A phrase clause keeps every word in order, but uses at most the first 16 words (`PHRASE_WORDS_KEPT`), which hold a whole verse. Both keep the cost of a long query of common words near that of a normal one. The API normalizes the query (NFKC, one space between words) before it applies the 100-character limit, so a short query that NFKC expands is cut back to 100 characters.

Both clauses are one `cross_fields` match over the title, the content, and `poet_name`. So a word of the poet's name counts as a word of the poem. Readers search this way (`المتنبي الخيل والليل`, `شعر نزار قباني الحب`). Before, the name was a word that no poem held, so it pushed a famous line off the first page, or cost the search its result.

The first clause keeps the first page the same for most searches. A two-word query requires both words, so the poems that have only one of the words drop out. Otherwise they fill the results and make the total too large. For `قفا نبك`, 3,166 poems have either word, and 206 have both.

The second clause is for a query that the stemmed analyzer drops fully, such as a query of only Arabic stopwords (`هذا`, or `من أنت`).

- The stop filter runs after `arabic_normalization`. So a stopword typed with diacritics, such as `هَذا`, is also dropped.
- For any other query, a document that holds every term already passes the first clause.
- The folding runs before the stop filter. So the stopwords that Lucene spells with `ى` (`على`, `حتى`, `لدى`) arrive as `علي`, `حتي`, and `لدي`, and the filter does not drop them. `علي` is also the name Ali, so they stay on purpose.

**Tiers only rank.** Every tier clause is in `should`. So it can add score, but it never admits a document alone.

The poem tiers are below. The normalized tiers are multiplied by the field weight (`title: 4`, `content: 1`). The stemmed tiers are not:

| Tier                | Boost   | Clause                                                                            |
| ------------------- | ------- | --------------------------------------------------------------------------------- |
| `TITLE_EXACT`       | 2306867 | constant, `term` on `title_exact` and a phrase on `title` (1 or 2 words)          |
| `TITLE_START`       | 2097152 | constant, `prefix` on `title_exact` and a phrase on `title` (1 or 2 words)        |
| `WHOLE_TITLE`       | 32768   | `term` on `title_exact` (3+ words)                                                |
| `NORMALIZED_PHRASE` | 4096    | `match_phrase`, normalized (half for a changed particle spacing)                  |
| `FUZZY_PHRASE`      | 4096    | constant, fuzzy `intervals` (3+ words)                                            |
| `STEM_PHRASE`       | 512     | `match_phrase` on the stemmed field                                               |
| `WORD_PAIR`         | 512     | constant for each pair, `match_phrase` of two query words on `content` (6+ words) |
| `NORMALIZED_ALL`    | 64      | `operator: and`, normalized                                                       |
| `STEM_ALL`          | 8       | `operator: and`, stemmed                                                          |
| `NORMALIZED_MOST`   | 4       | `minimum_should_match: "2<-1"`, normalized                                        |
| `STEM_SOME`         | 1       | `match`, default OR, stemmed                                                      |

On the content, the three "all" and "most" tiers are a `cross_fields` match over the content and `poet_name`, so the poet's name can supply a word. On the title, they are a plain `match`.

**Titles that start with the query.** For one or two words, a title that is the query and a title that starts with it share one tier. `TITLE_EXACT` is `TITLE_START` plus a tenth, so the exact title wins a tie between equals.

- A classical poem has no title of its own: its title is its first line. So before this tier, only a modern poem could be titled exactly `قالت` or `يا رب`, and the era weight (1.1) and popularity (at most 3) never lifted a classical poem past a tier that is 8 times higher. `قالت` listed 0 classical poems in its top 10, and `يا رب` 1, with Abu Nuwas's `يا رب إن عظمت ذنوبي كثرة` 10th. Now they list 6 and 7, and Abu Nuwas is 2nd. On the test set, `بانت سعاد` now finds Ka'b's poem first, not a later poem with that exact title.
- `TITLE_START` is a `prefix` query on `title_exact`, together with a phrase match on `title`. `TITLE_EXACT` needs the same phrase, so both mean the title as typed. A title that matches only with a particle split or joined gets half of `TITLE_START` (see "Particles typed with or without a space"). The prefix alone also matches a title that opens with a longer word, and the keyword normalizer trims a space typed after the query. So `يا ليل` listed `يا ليلتي` and `يا ليلة السفح` second and third, and `قال` listed `قالوا`. The phrase needs the whole last word. The keyword normalizer folds the query the way it folds the title.
- Both clauses are constants. A scored clause ranked a short title with a rare word far above the same words in a long first line, which is the gap this tier closes. Within the tier, the other tiers, era, and popularity order the poems.
- When the query holds a word with a hamza, both clauses also need the title to hold that word as typed (`title_hamza_spelled`, see "Typed hamza"). The keyword folds the hamza, so without this `الأم` put the titles that start with `إلام` and `ألام` above the poems about a mother.
- The tier costs about nothing: on the test set's queries of one or two words, the Elasticsearch time stayed at p50 5 ms and p95 9 ms.

`NORMALIZED_MOST` is for a line typed from memory with one word wrong (`بجنب الغضى` for `بجنب الغضا`, `فيا ليت` for `ألا ليت`). Without it, the poem that holds every other word scored the same as a poem that holds a few of them. A query of one or two words needs every word, so the tier only adds to `NORMALIZED_ALL` there.

`FUZZY_PHRASE` is for a line typed with a letter missing or wrong (`الخيل والليل والبداء تعرفني`). A query of three words or more adds a constant `FUZZY_PHRASE` (the `NORMALIZED_PHRASE` boost, without BM25) to the poems whose content holds the words in order, next to each other, each within the usual typo distance. It is an `intervals` query, `all_of` with `ordered: true` and `max_gaps: 0`, with a `fuzzy` rule (`prefix_length: 1`) for each word of `FUZZY_WORD_MIN_LETTERS` (5) letters or more, and a `match` rule for each shorter word. It is not in the highlight query, so the highlight still marks only the words as typed.

- Without it, a poem that held the other words in any order ranked with the line itself.
- Of the 32 famous verses in the test set, each searched with one letter dropped from its longest word, the original came first in 22 before and 28 after. On the test set, `typo-ta'rifuni` went from 4th to 1st and `partial-hayah` from 6th to 3rd. `typo-sharaf-joined` went from 8th to 9th.
- Short words match exactly because of cost. A fuzzy short word, such as `على` or `اهل`, expands to many common terms, and the query then walks the positions of all of them. With every word fuzzy, `على قدر أهل العزم تأتي العزائم` took 226 ms in Elasticsearch, against 56 ms with the limit. The limit gives up words of four letters or fewer: `بأيت` for `بأية` stays 10th, where it was before the tier.
- On a warm benchmark of the test set and 100 poet names, queries of four words or more take a median of 4 to 7 ms more than without the tier.

`WORD_PAIR` is for a line typed with two words wrong, or with one word wrong in the middle. A query of six words or more adds one constant `WORD_PAIR` (the `STEM_PHRASE` boost) for each pair of neighbouring query words that the content holds as a phrase, when it holds all but two of the pairs (`minimum_should_match`). One wrong word breaks the two pairs around it. The same clause opens the recall gate.

- A reader typed `أتضعن يا قلب مع من ضعن`, with `ض` for `ظ` twice. Only 2 of the 4 stemmed words were right, so the recall floor did not admit al-Mutanabbi's `أتظعن يا قلب مع من ظعن` at all. It holds 3 of the 5 pairs, and now comes first.
- On the test set, `typo-bi'ayyit` (`بأيت` for `بأية`, a word too short for `FUZZY_PHRASE`) went from 10th to 1st, and `recall-shabab-full` from 4th to 1st. No case got worse.
- Five words or fewer get no pairs. There, all but two pairs is one phrase of three words, which is weak: `مالك بن الريب يرثي نفسه` ranked five poems that mention the poet's full name above his own.
- The pairs are plain phrase queries on `content`. No subfield indexes them, so the index is no larger.

The stemmed tiers have no title weight, because the stemmed analyzer drops stopwords. A query of mostly particles, such as `من لي لها`, becomes the single stemmed word `لي`. With a weight of 4 on a short title field, that one word ranked above the poem that held all three words as typed. The normalized tiers keep the weight. So a title that holds the words as typed still ranks above the same words in the content.

The spacing by powers of two is wide on purpose. Many weak content matches together cannot score above an exact title hit.

**The verbatim group.** A query of three or more words adds one group above every tier: the poems that hold the typed words as a phrase, in the title or the text.

- In that group, the oldest classical era comes first (`CLASSICAL_ERA_SLUGS`, in chronological order). Every later or unknown era shares one rank below them. Within a rank, the tiers decide.
- So for a famous line that later poets quote, often as their title, the poem that the line comes from comes first. Of 76 famous verses, the original went from first in 46 to first in 67, and from the top 3 in 60 to the top 3 in 74.
- The group is a `dis_max` of two parts, with `tie_breaker` 0.01, so the ladder still orders poems of one rank:
  - a `ByEra` query (a `function_score` with `score_mode: first` and `boost_mode: replace` in Elasticsearch) that gives each verbatim poem a constant for its era: `VERBATIM_FLOOR`, plus `VERBATIM_ERA_STEP` for each rank, far above any tier score.
  - the tier ladder, times the variant weight and popularity (below).
- The half weight of a variant applies only to the ladder, never to the era constant. So a classical verse that survives only in a variant keeps the rank of its era. It does not fall below every later poem that quotes it. Both variants of one poem share the constant, and the ladder still lets the primary represent the poem.
- One or two words would put thousands of poems in the group, so they keep the plain ladder.
- Only words that hold a letter or a digit count. So a lone `؟` or `...` does not make a two-word query into a three-word query.
- The later eras share a rank, because in practice their split does not follow time. Modern poets who quote a contemporary poet are filed under the earlier era. And an unknown era is not a time.

**Request words.** A ranked search first drops the words that describe the request rather than the poem, such as `قصيدة`, `ابيات`, `شعر`, and `ديوان` at the start of the query, and `للشاعر` anywhere (see `docs/exceptions.md`). So `قصيدة بانت سعاد` searches `بانت سعاد`, and `شعر عنترة بن شداد` lists Antara.

- A word stays when it is the whole query, and in an exact search.
- `عن` right after a dropped word opens a subject, so it is dropped too: `قصيدة عن الأم` searches `الأم`. A subject gets no poet clause. Before, `عن` counted as a word of the poem, and the first result was a poem that held `عن آلام`.
- When a word was dropped, a `match_phrase` of the rest on `poet_name_name_normalized` adds the constant `WHOLE_POET_NAME` (below), above the title tiers. `poet_name_name_normalized` uses the poets index's `arabic_name_normalized` analyzer, so `قصائد امرئ القيس` and `قصائد أبي نواس` match `امرؤ القيس` and `أبو نواس` (see "Poet names"). The same phrase also opens the recall gate, and passes the typed hamza test below, because the hamza of `امرئ` is in the name, not in the poem. In a search of three words or more, the poet's poems also join the verbatim group, so `شعر أبي فراس الحمداني` lists his poems above the poems that quote his full name. So `قصائد محمود درويش` lists his poems above the poems titled with his name. A bare query does not get this phrase match, because a single word of a name, like `جميل`, would then rank every poem of every poet with that word above the poems that hold it.
- One word after a request word is a subject as often as a poet (`قصيدة العيد`, `شعر الحب`). So its phrase match on `poet_name_name_normalized` adds only `WORD_OF_POET_NAME`, half of `TITLE_START`: the titles that open with the word come first, and the poems of a poet named with it follow. Before, both searches listed only the poems of poets named `العيد` and `الحب`. A poet with at least `ONE_WORD_POET_MIN_POEM_COUNT` (100) poems keeps `WHOLE_POET_NAME`, the same rule as a bare one-word name. Without it, `شعر شوقي` listed no poem by Shawqi in the first 20, and `قصائد درويش` listed Darwish second. The price: `قصيدة العيد` and `شعر الحب` list the poems of محمد العيد آل خليفة (263 poems) and محسن أبو الحب (238 poems) first. No poem count separates those two poets from Darwish (448 poems), and a poet search by surname that lists none of the poet's poems is the worse miss. A reader who asks for the subject with `عن` (`قصيدة عن العيد`) gets the subject alone.
- A bare query that is a poet's whole name matches `poet_name_compact` instead (a whole-value field with the `arabic_compact` normalizer: the folded name without its spaces, so only the full name matches). The name can be typed joined: `ابونواس` and `محمد عبدالباري` list that poet's poems, as `name_compact` does on the poets index. Other poets write about famous poets, often with the name in the title, so before this `احمد شوقي` listed none of Shawqi's poems in the top 10, and `المتنبي`, `البحتري`, `امرؤ القيس`, and `نزار قباني` one each.
  - On 300 random two-word poet names, the poet's own poems in the top 10 went from 0.09 to 5.1 on average. 14 of them lost poems titled with the name, such as poems addressed to `ابن سينا`, because the query names the poet exactly.
  - A name of two words or more adds the constant `WHOLE_POET_NAME` (the same as `NAMED_COLLECTION`) and joins the verbatim group, so `عنترة بن شداد` lists his poems above a poem titled with his name.
  - A one-word name adds the same constant, but only for a poet with at least `ONE_WORD_POET_MIN_POEM_COUNT` (100) poems. Each poem carries its poet's count as `poet_poem_count`. Some one-word poet names are also common search words (`شمس`, `سلام`, `ندى`, `مها`), and those poets have under 30 poems each. Without the limit, `شمس` listed ten poems by the poet شمس and no poem about the sun. The 28 one-word poets with 100 poems or more are the well-known ones (`المتنبي`, `البحتري`, `الفرزدق`, `جرير`, `الخنساء`).

**Named collections.** Each poem document carries `collection_name`, the name of its collection (`docs/domain.md`, "Collection"), with a `collection_name_stemmed` field. A ranked poem search adds two `constant_score` clauses of `NAMED_COLLECTION` (`WHOLE_TITLE` × 1024, about 34 million). This is above every tier score seen on the full corpus (about 25 million), and below the verbatim group. Each clause also opens the recall gate.

- The collection clause: a query word matches the collection name as written, and all query words but one match across it and `poet_name`. So `المعلقات` and `المعلقات السبع` list the Mu'allaqat above modern poems titled `المعلقات السبع`. The one spare word lets `السبع` or `العشر` pass.
- The collection-and-poet clause: a query word matches the stemmed collection name, and all query words but one match `poet_name_name_normalized`. So `معلقة عنترة` and `معلقة امرئ القيس` find that poet's Mu'allaqa, while `روحي معلقة` ("my soul hangs") still finds the poem with that title first: `روحي` is no poet's name. In a search of three words or more, this clause also joins the verbatim group, so `معلقة عمرو بن كلثوم` ranks his Mu'allaqa above the poems that quote his name.
- The clauses are constant because the collection name is a fact about the poem, not a measure of the match. With a BM25 score, the many poems that share a collection name got a low IDF, and an exact title with a rare word beat them. A constant still gets the multipliers below, so a stem-only clause put the famous, classical Mu'allaqat above `روحي معلقة`. The poet name requirement fixes that.
- `معلقة` used to be a request word, dropped so that `معلقة عنترة` searched `عنترة`. The collection clauses now use it, so it is searched like any word.

**Typed hamza.** When a word of the query carries a hamza (`ء`, `أ`, `إ`, `آ`, `ؤ`, or `ئ`), a ranked poem search of one or two words also multiplies a score by `TYPED_HAMZA_WEIGHT` (32: one tier times the title weight, so a title that only folds to the word cannot outrank it). This applies to a poem whose title or content holds every such word as typed, on `title_hamza_spelled` or `content_hamza_spelled` (`cross_fields`, `operator: and`), or whose poet's name is the query (`match_phrase` on `poet_name_name_normalized`). Words typed without a hamza add no condition, so a reader who leaves one out loses nothing. Poems that match only the folded spelling still match, but lower. Before this, `الأم` listed nine poems with `إلام` or `ألام` in their titles above the first poem about a mother. A verbatim search (three words or more) gets no such function, so its era order stays. On 20 common words with a hamza, the share of top-10 results spelled as typed went from 159 of 200 to 190 of 200. 64 scored the same, and the ranking test set did not change.

**Classical eras.** A ranked poem search with no era filter then multiplies the score of a poem from a classical era by `CLASSICAL_ERA_WEIGHT` (1.1), in a `function_score`. The classical eras are jahili to mamluki (`CLASSICAL_ERA_SLUGS`).

- Every other poem's score stays the same. So a classical poem passes a later one only when its score was already within about 9% of it.
- It never changes which poems match.
- A search with an era filter, and a search with `exact=true`, get no boost.
- The browse with an empty `query` and no era filter uses the same weight (see below). There it becomes a strict order, because every browsed poem has the same score.
- The list is the same eight eras as the related-poems pool (`tmp_pool` in `scripts/db/sql/refresh-related-poems.sql`). Change both together.

**Popularity.** A ranked poem search of one or two words also multiplies the score of a poem by `1 + POPULARITY_WEIGHT × v / (v + POPULARITY_PIVOT)`, where `v` is the poem's `viewer_count`: the people who opened its page (`docs/domain.md`, "Popularity"). The weight is 2 and the pivot is 20. This is the saturation curve of Elasticsearch's `rank_feature`, as one `script_score` function.

- A poem nobody viewed keeps its score. One viewed by 20 people gets 2 times, and the most viewed get close to 3 times. A tier is 8 times the one below, so popularity orders poems within a tier and never lifts a poem over a better match.
- `viewer_count` is a plain integer, not a `rank_feature` field. A `rank_feature` query can only add to a score, and an added amount would swamp the low tiers and vanish in the high ones.
- A verbatim search (three words or more), and `exact=true` from three words, apply it only to the ladder inside the verbatim group, never to the era constant. There the ladder counts at 0.01, so popularity orders poems within one era rank and never moves one across ranks: the highest ladder score seen (about 25 million) times 3 times 0.01 stays below `VERBATIM_ERA_STEP`. Modern poems that answer a famous poem often take its first line as their title, and the exact title tier put them above the original in the same era rank. The originals have the viewers: al-Shabbi's `إذا الشعب يوما أراد الحياة` 82 against 4, and Shawqi's `قم للمعلم` 43 against 0. On the ranking test set, 17 cases moved up: every `verse` case is now first (from 91%), `typo` went from 56% to 67% first, and `partial` from 25% to 75%. One weak descriptive search (`مالك بن الريب يرثي نفسه`) moved from 4th to 8th.
- A browse with an empty `query` gets no such function.
- On the ranking test set it found 3 more targets and put 4 more in the top 10 (weight 1). Weight 2 lifted one more (`meta-qasida-khayl` from 8th to 4th). Weight 4 changed nothing more. No case got worse, the poet checks stayed at 300 of 300 and 39 of 40, and p95 latency stayed at about 50 ms.

**Poets** use a flatter, independent ladder over the name and the nickname: exact 12 (name only), phrase 6, stemmed 3, prefix or autocomplete 2, and fuzzy 1 (`fuzziness: AUTO:4,7`, name only).

- The fuzzy tier keeps the 50 most similar terms (`SIMILAR_TERMS_KEPT`) and scores a typo match by its edit similarity alone. It does not mix document frequencies across the expansions.

As with poems, a filter decides membership, and the ladder only ranks. The filter is a `cross_fields` match with `operator: and`. It admits a poet when one of these is true:

- every query word matches the name or the nickname as a stem
- every word matches as a prefix
- every word is within a typo of a word of the name (`fuzziness: AUTO:4,7`)

The typo rule allows no typo for a word of up to three letters, one typo for four to six letters, and two from seven letters.

- From two words, the typo can be in the first letter (`prefix_length: 0`). Typos in the first letter are common in Arabic, because many letters differ only by their dots (`فباني` for `قباني`, `غنترة` for `عنترة`). Every word must still match, so a line of verse still lists no poet.
- A single word must have its first letter correct (`prefix_length: 1`). Without that, a common word lists poets through a dot typo. For example, `دمعة` listed 26 poets named `جمعة`.

Three-letter words get no typo, because almost every one is one letter away from some word of a name. For example, `أمي` was one edit from `ابي`. The name synonyms make that equal to every `أبو`, so it listed 1,952 poets.

- A line of verse lists no poet.
- A single common word can list poets, through a real word of a name (`الله` in `عبد الله`) or a prefix (`حب` admits `حبيب`).
- `cross_groups` builds one `cross_fields` clause for each group of fields that share an analyzer, and keeps the best. This is why the analyzers do not mix.
- Prefixes start at two letters. So a final one-letter word (`نزار ق`) admits no one.
- Words that the analyzers drop, like punctuation, are ignored.

**Poet popularity.** A ranked poet search multiplies the ladder score by the poet's poem count, damped. It is a `Factor::PoetPopularity` on `poem_count` (`log2p` damping with `factor: 0.01`, `POET_POPULARITY_FACTOR`), a `field_value_factor` in Elasticsearch.

- So a poet with 104 poems scores about 1.6 times a poet with a single poem, and a poet with 2,000 poems about 5 times.
- It settles near-ties for the poets that readers look for. Before, `زهير` ranked poets whose whole nickname is that word above Zuhayr ibn Abi Sulma (26th). A one-word field scores more than the same word in a four-word name.
- It was measured on the full index (#185), over the common names of 42 famous poets. Before: 33 first, and Zuhayr not on page 1. After: 39 first, and all on page 1 (Zuhayr 5th, behind other poets of that name with more poems).
- 300 minor poets searched by their whole name, and 40 by a nickname that no one else has, all stayed first.
- A factor of 0.02 already put the exact names of two minor poets second. So the exact tier still wins only while the factor stays this small.
- Exact (`exact=true`) poet searches and browsing are not multiplied.

## Poems and poets are queried separately

There are two independent index searches. They run at the same time, with `tokio::try_join!`, and are **never merged**. The response has separate `poems` and `poets` page responses, each with its own pagination. `relevance` is the raw score. So **scores cannot be compared between the two sets**. Do not interleave them.

Equal scores get an explicit tiebreak, so the order does not depend on Lucene's internal document order, which segment merges can change:

- Ranked and exact poem searches sort by `relevance desc`, then `id asc`.
- Poet searches sort by `relevance desc`, then by the order of the `/poets` list (`poem_count desc`, `name_sort asc`, `id asc`). So among equally good matches, the poet with more poems comes first.

Filters:

- Poems filter by poet, era, meter, theme, rhyme, poem type (`poem_type_slug`), and collection.
- Poets filter by era only.
- A poem-only filter with `sections=poets` is a 400, not a request that silently does nothing.

**An empty `query`** becomes `match_all`, with no highlighting.

- For poems with an era filter, it sorts by `id desc`.
- With no era filter, it is wrapped in the classical-era `function_score`, and sorts by `relevance desc`, then `id desc`. Every browsed poem has the same score, so every classical poem comes first, then the rest, each group with the newest id first.
- The result window is 10,000. So a large filter, such as meter `altawil` (about 26,900 classical poems), reaches only its classical poems by paging. The rest need an era filter.
- Poets browse by `id desc`. The `/poets` list sorts by `poem_count desc`, then `name_sort asc`, then `id asc`.

**`exact=true`** replaces the whole ladder with a single phrase match: on the title or the text for poems, and on the name or the nickname for poets. It has no tiers, no fuzziness, and no ngrams. Letter folding still applies, because it is a char filter, not a query option.

- For poems, the phrase is matched on `title_hamza_kept` and `content_hamza_kept`. So diacritics and hamza carriers still fold, but a standalone `ء` stays. Exact `ماء` finds `ماء` and never `ما`, and exact `السماء` does not find a poet's `السما`. The normal search still finds both.
- From three words, exact poems use the same verbatim era group as the ranked search: the oldest classical era first, and BM25 times popularity within a rank. Shorter exact queries are ordered by BM25.

**Limits:**

- 20 results on each page, and page 500 at most.
- Totals stop at 10,000 (`MAX_SEARCH_RESULT_COUNT`).
- `query` has at most 100 characters. These are characters, so a classical verse copied with its diacritics fits: 99.7% of them do.
- A filter takes at most 100 slugs.

The API normalizes `query` before it searches, on `/search` and on `/poets`:

1. Unicode NFKC. Letters pasted from a PDF in presentation forms become plain letters, and a decomposed hamza is composed.
2. Every run of whitespace becomes one space, and the ends are trimmed.

The response echoes the normalized query. The 100-character limit counts the query as sent, before normalization, because NFKC can expand one ligature (U+FDFA) to 18 letters.

## Snippets

The highlighter (`apps/api/src/features/search/index/highlight.rs`) marks the **whole** content field with `<mark>` tags, not fragments. It reads the marks from `content`, `content_stemmed`, and `content_hamza_kept`, so a stem hit still highlights the normalized form.

Every request has its own `Mark` rules (a `highlight_query` in Elasticsearch), never the whole search query, because the highlighter matches them again against each hit.

- A ranked search highlights through seven plain `content` clauses: the normalized and stemmed phrases, both with every word, the stemmed words with any of them, and the normalized phrase in each particle spacing. These give the same `<mark>` tags as the full query, which only adds title clauses, era weights, the verbatim group, and clauses whose words these already mark. On a long poem, this costs a quarter as much.
  - The highlight does not reuse the ranking ladder. The ladder's `cross_fields` clauses and its `NORMALIZED_MOST` clause mark no other words, but they made the highlight of a line-length query cost about 5 ms more for each search. On the 99 queries of three words or more, the marks were identical either way.
- For a query with a standalone `ء`, a `Mark` on `content_hamza_kept` marks only the words as typed (`ماء`, not `ما`). A poem that matched only through the folded spelling then has no highlight, and shows its first verse.
- An exact search always highlights through a `match_phrase` on `content_hamza_kept`. So only the phrase as typed is marked.

The indexer stores the character span of every word of `content`, `content_stemmed`, and `content_hamza_kept` (`content_spans`, `content_stemmed_spans`, `content_hamza_kept_spans`, encoded in `crates/search/src/spans.rs`). The highlighter maps each matched position from the postings to its span, and does not analyze the poem's text again. Before version 34, without stored offsets, a search that returned the longest poem (about 390,000 characters) took 176 ms, and 10 ms without highlighting.

The API then picks one verse to show. It splits the content on the newline. So a snippet is always one full verse or one single line, and never joins two verses. It scores each verse by its longest single `<mark>` run. Three details are important:

- A phrase can be highlighted across a `*` or a newline, because the tokenizer treats both as ordinary separators. So one `<mark>` can open in one part or verse, and close in the next. Before scoring, the API closes such a mark at the end of its part, and opens it again at the start of the next part. So every part has balanced tags, and each part of the mark counts for its own verse.
- The run is measured in **characters** (Unicode scalar values).
- The comparison is strictly greater. So on a tie, the **earlier** verse wins. The `keeps_the_first_of_two_equal_spans` test checks this.

With no highlight, the API uses the first verse.

## English

The index holds the English translation next to the Arabic text: `title_en`, `content_en`, and `poet_name_en` for poems, and `name_en`, `name_en_autocomplete`, and `nickname_en` for poets. The indexer reads them from the translation tables. A poem or poet without a translation leaves them empty.

- Only a request with `locale=en` searches them, on `/search` and on the `query` of `/poets`. The query is then "the Arabic query, or the English query", over the same filters. Without `locale`, the query and its results are the Arabic search as before.
- English text uses the `english_stemmed` analyzer: the standard tokenizer, lowercase, `decimal_digit`, and the Snowball English stemmer, so `weeping` finds `weep`, and `٣٣` finds `33` as it does in Arabic text. Poet names also get an edge ngram (`english_autocomplete`), which the search matches with `english_plain` (lowercase and `decimal_digit` only), so `mutan` finds `al-Mutanabbi`.
- An English poem match needs every word in the title, the verses, or the poet name. A phrase in the title ranks first, then a phrase in the poet name, then a phrase in the verses. Popularity breaks ties.
- An English poet match needs every word in the name prefixes, or in the name and the nickname.
- The snippet marks the English words whose stems the query holds, in the stored English verses, and picks the verse with the same rule as the Arabic snippet. When only the Arabic text matched, the snippet stays Arabic. Browsing in English shows the first English row.

## What search does not do, on purpose

These are stated so that nobody looks for them:

- no synonyms beyond the closed list of name forms
- no recency decay
- no normalization of scores across the indices
- no `search_as_you_type` field (the edge ngram is our own)
- no fuzziness for poems. For poets, it admits a typo within the name (none below four letters).

The query builder supports poet highlighting, but `/search` turns it off.
