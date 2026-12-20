# qafiyah-prosody

Finds the meter of Arabic verse. It is a dev tool: it reads poems from the dev database, finds labels that look wrong, and proposes meters for poems whose meter is unknown. It never writes data. The plan is `docs/superpowers/plans/2026-12-20-meter-detector.md` (local only).

- `src/text.rs` turns a part into words of letters. Each letter keeps its marks as a set, so mark order does not matter, and its byte range in the original part. Typos in the marks are repaired and reported as suspect marks.
- `src/arudi.rs` gives each letter its possible sounds (`1` moving, `0` silent), each with a cost. A written mark leaves one sound at cost 0. An unmarked letter gets every sound it can have, at a cost. The rules cover shadda, tanween, hamzat al-wasl, the article with sun and moon letters, long vowels, the pronoun ha, the plural mim, and lengthening at the end of a part.
- `words.json` spells the words whose writing hides their sound (هذا, الله, عمرو). A spelling fills only the marks that the text leaves out. `silent` and `optional_silent` name letters by index.
- `meters.json` holds the feet with the pattern of each variation, and the meters with the variations each foot position allows, at a cost (0 common, 1 uncommon, 2 rare). `prefer_on_tie` names the family that wins when two families scan the same and no foot tells them apart (al-rajaz over al-kamil with idmar in every foot).
- `src/meters.rs` expands every form into its patterns, and puts them in one trie for first parts and one for second parts. Each accepting node keeps the cheapest feet for each form.
- `src/scan.rs` walks each part's sounds through the trie, keeps the cheapest path to each node, and joins the parts of one form. The verdict is `Detected`, `Ambiguous`, or `Abstained` with a reason. A verse with mostly unmarked letters abstains (`NeedsDiacritics`).

## Tests

- `gold/verses.json` holds hand-scanned verses with their meter and scansion. `tests/gold.rs` checks every one. Only a person adds or changes an entry.
- The rule tests in `src/arudi.rs` start with the failures of the closed pull request #25.
