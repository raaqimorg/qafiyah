# Data

The versioned snapshots of the data live in the private R2 bucket `qafiyah-data`, not in git. This directory holds their READMEs, and the small sample that `bun run dev` restores by default.

- `db/`: PostgreSQL dumps. Scripts handle them (`bun run db:reset`, `bun run db:reseed`). `bun run dev --dump <folder>` downloads one and seeds itself from it. See `db/README.md` and `db/MAINTAINERS_GUIDE.md`.
- `avatars/`: zips of the poet avatar images. R2 serves a copy at `cdn.qafiyah.com`. See `avatars/README.md`.
- `feelings/`: the feelings that a language model gave each classical verse, the input of `feeling_verses`. See `feelings/README.md`.
- `index/`: prebuilt search indexes, one for each dump and analysis version. See `index/README.md`.

All four use the same layout, in the bucket and on disk: `{category}/{sequence}_{DD}_{MM}_{YYYY}/`. An `index/` folder adds a key to the name of its dump. Git ignores every downloaded folder. Only `db/0000_default/` (the sample) is committed.

## The bucket

- Each snapshot folder holds its files and a `SHA256SUMS`. The upload writes `SHA256SUMS` last, so a folder without it is not complete.
- `data/snapshots.sha256`, in git, pins the SHA-256 of each snapshot's `SHA256SUMS`. A download is used only when its `SHA256SUMS` matches that pin. So a token that can write to the bucket cannot swap a snapshot: the pins come from the repo, not from the bucket.
- A bucket lock keeps every snapshot under `db/`, `avatars/`, and `feelings/` forever. No token can delete or overwrite one, not even the maintainer's. The lock does not cover `index/`, which can be built again.
- The bucket has no public URL.

## Access

The bucket is for the maintainers. To use the data, use the free public API at <https://api.qafiyah.com/v1/docs>. If you need a higher limit, write to api@qafiyah.com, and we raise it for free.

A bucket token gives four values: `DATA_R2_ENDPOINT`, `DATA_BUCKET`, `DATA_R2_ACCESS_KEY_ID`, and `DATA_R2_SECRET_ACCESS_KEY`.

## Download

With a clone of this repo, put the four values in a root `.env` file, which git ignores. Then:

```bash
bun run data:pull                              # the newest dump, into data/db/
bun run data:pull db/0046_15_10_2026           # one dump
bun run data:pull avatars/0001_09_10_2026      # one avatar snapshot
```

It refuses a snapshot that `data/snapshots.sha256` does not pin. After each download, it checks the `SHA256SUMS` against the pin, then each file against the `SHA256SUMS`. With no argument, it takes the newest pinned dump. `bun run dev --dump <folder>` and `bun run db:reset --dump <folder>` run the second command for you.

## Upload (maintainers)

```bash
bun run data:push data/db/0047_25_10_2026
```

It writes `SHA256SUMS`, uploads the files, uploads `SHA256SUMS` last, and adds the pin to `data/snapshots.sha256`. Commit that file with the change that uses the snapshot: `db:reseed` and deploys read the pins of the commit that they deploy. It needs the maintainer token, and it refuses a folder that is already complete in the bucket. If an upload fails, run it again. It uploads the missing files.

## Take a record out

The lock refuses every delete, so a removal takes three steps:

1. Remove the lock rule of the prefix: `wrangler r2 bucket lock remove qafiyah-data --name <category>-forever`.
2. Delete the object.
3. Add the rule again: `wrangler r2 bucket lock add qafiyah-data <category>-forever <category>/ --retention-indefinite`.
