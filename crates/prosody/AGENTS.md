# qafiyah-prosody

Finds the meter of Arabic verse. It is a dev tool: it reads poems from the dev database, finds labels that look wrong, and proposes meters for poems whose meter is unknown. It never writes data. The plan is `docs/superpowers/plans/2026-12-20-meter-detector.md` (local only).

- `src/text.rs` turns a part into words of letters. Each letter keeps its marks as a set, so mark order does not matter, and its byte range in the original part. Typos in the marks are repaired and reported as suspect marks.
- `src/arudi.rs` gives each letter its possible sounds (`1` moving, `0` silent), each with a cost. A written mark leaves one sound at cost 0. An unmarked letter gets every sound it can have, at a cost. The rules cover shadda, tanween, hamzat al-wasl, the article with sun and moon letters, long vowels, the pronoun ha, the plural mim, and lengthening at the end of a part.
- `words.json` spells the words whose writing hides their sound (هذا, الله, عمرو). A spelling fills only the marks that the text leaves out. `silent` and `optional_silent` name letters by index.
- `meters.json` holds the feet with the pattern of each variation, and the meters with the variations each foot position allows, at a cost (0 common, 1 uncommon, 2 rare). `prefer_on_tie` names the family that wins when two families scan the same and no foot tells them apart (al-rajaz over al-kamil with idmar in every foot).
- `src/meters.rs` expands every form into its patterns, and puts them in one trie for first parts and one for second parts. Each accepting node keeps the cheapest feet for each form.
- `src/scan.rs` walks each part's sounds through the trie, keeps the cheapest path to each node, and joins the parts of one form. The verdict is `Detected`, `Ambiguous`, or `Abstained` with a reason. A verse with mostly unmarked letters abstains (`NeedsDiacritics`).
- `src/words.rs` is the word table. It learns the spellings of every word form from the poems of a run, in memory, and fills the marks that a bare word leaves out when the spellings agree. It never fills the last letter, because the case ending depends on the sentence.
- `src/poem.rs` scores every form over all verses of a poem. A meter is detected when at least 75% of the verses fit it and the next meter is far enough behind.
- `src/free.rs` scans free verse: one pass over the whole poem for each one-foot meter, where a line may end on any foot and a foot may run on into the next line.
- Nabati (`Prosody::scan_nabati_poem`) reads the text in dialect: a vowelless first letter may be still, a long vowel may shorten at a cost, and a still letter after a long vowel may count as a short syllable. Its meters are the 76 syllable templates of Sowayan's study of nabati prosody (`nabati_templates` in `meters.json`: `+` long, `-` short, `1` either, `(x)` dropped in one hemistich). Each hemistich is scored on its own, so the fit counts are hemistichs.
- A muwashshah (`Prosody::scan_muwashshah`) is scanned line by line, and each meter is listed with the lines it was detected on. Its label never changes.
- `src/bin/prosody-eval.rs` reads poems as JSON Lines and writes a report: the fix list, the needs-review list, and the proposals for unknown meters (classical, the default), or `--free-verse`, `--nabati`, or `--muwashshah`. Run it with `bun run corpus:evaluate-meters --mode <mode>`.

## Tests

- `gold/verses.json` holds hand-scanned verses with their meter and scansion. `tests/gold.rs` checks every one. Add an entry only after scanning the verse by hand.
- `tests/fixtures/sample-poems.json` holds the 100 sample poems with the verdict that was reviewed for each. `tests/sample.rs` fails on any change. When a rule change moves a verdict, check the poem by hand, then update its expected verdict.
- The rule tests in `src/arudi.rs` start with the failures of the closed pull request #25.
