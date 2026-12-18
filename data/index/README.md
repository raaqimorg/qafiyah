# Search Index Snapshots

These are prebuilt Tantivy search indexes, one for each dump and version of the search analysis. A deploy or a reseed downloads one into the `qafiyah-search-index` volume. Production never builds the index.

## Where they are

The snapshots live in the private R2 bucket `qafiyah-data`, under `index/`, not in git. `../README.md` says how to download one.

The bucket lock does not cover `index/`. A snapshot can be built again from its dump and the code, so delete old ones freely.

## Directory naming

Each snapshot is in `{dump folder}_{key}`, for example `0050_12_12_2026_77d45effcb59`. The key is the first 12 hex digits of the SHA-256 of the two index directory names that `qafiyah-search-indexer dirs` prints. Those names hold the index hash of each index, so the key changes whenever the analysis or the schema changes.

## Contents

Each snapshot folder holds `poems-<hash>.tar`, `poets-<hash>.tar`, and a `SHA256SUMS`. Each tar holds one index directory. The tars are not compressed, because zstd saves only about 20% on these files.

## Build and upload (maintainers)

Restore the dump into the dev database first (`bun run db:reset --dump <folder>`), then:

```bash
bun run index:push 0050_12_12_2026
```

It checks that the dev database holds that dump, builds the index on your machine, packs it, and runs `bun run data:push` on the folder. Commit the new pin in `data/snapshots.sha256`: until a deploy carries it, the deploy builds the index itself.

## Install (server)

`bun run deploy` and `bun run db:reseed` run `scripts/data/index-install.sh`. It checks that the database holds the same dump, downloads the matching snapshot, unpacks it beside the live index, and swaps the directories in. A reseed runs it in two steps: `--stage` unpacks the index before the database swap, and `--activate` moves it into place after the swap commits. When no snapshot matches, the deploy or the reseed stops before it changes the API or the database. Run `bun run index:push <dump-folder>` from the commit you deploy, then run it again.
