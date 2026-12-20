# qafiyah-prosody

Finds the meter of Arabic verse. It is a dev tool: it reads poems from the dev database, finds labels that look wrong, and proposes meters for poems whose meter is unknown. It never writes data. The plan is `docs/superpowers/plans/2026-12-20-meter-detector.md` (local only).

- `src/text.rs` turns a part into words of letters. Each letter keeps its marks as a set, so mark order does not matter, and its byte range in the original part. Typos in the marks are repaired and reported as suspect marks.
