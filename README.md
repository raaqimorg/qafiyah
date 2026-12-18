<h1 align="center">Qafiyah <sub dir="rtl">قافية</sub></h1>

<p align="center" dir="rtl"><b>فهرس الشعر العربي</b></p>
<p align="center">The Arabic poetry catalog</p>

<p align="center">
  <a href="https://github.com/raaqimorg/qafiyah/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/raaqimorg/qafiyah/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Code: MIT" src="https://img.shields.io/badge/code-MIT-blue.svg"></a>
</p>

Qafiyah is a catalog of Arabic poetry, from the pre-Islamic era to the present, to read and search. Search every verse for a word or a phrase, or browse by poet, era, meter, rhyme, theme, and feeling. The code is open source. Anyone can use the free JSON API and the MCP server for AI assistants. Read it at [qafiyah.com](https://qafiyah.com).

|   Poems |    Verses |  Poets | Meters | Rhymes | Eras | Themes | Poem types | Collections |
| ------: | --------: | -----: | -----: | -----: | ---: | -----: | ---------: | ----------: |
| 340,796 | 5,711,545 | 17,341 |     44 |     36 |   12 |     10 |          3 |           1 |

<sub>From snapshot <code>0052_17_12_2026</code>. Poems and verses count every stored row, hidden poems and variants included. Eras and meters each count one "unknown" row. Poets count seven placeholder rows: one "unknown", and one "anonymous" for each of six eras.</sub>

<p align="center">
  <img src=".github/readme_screenshots.webp" alt="Four Qafiyah pages in Safari on an iPhone, from right to left: a search for a verse, a poem, a poet page, and the feelings wheel with its verses" width="100%">
</p>

## What it does

- **Search every verse.** Find a word or a phrase across 5,711,545 verses. Search reads Arabic the way people type it.
- **Browse.** By poet, era, meter, rhyme, theme, poem type, and collection.
- **The feelings wheel.** 127 feelings, each with the verses that express it.
- **Word endings.** Words that end with the same 1 to 4 letters, drawn from words that the poems use at least 3 times.
- **A free API.** Read-only JSON for the whole catalog, with no key for light use.
- **An MCP server.** AI assistants can search the catalog and quote it, with a link to each poem.

## Use it

**Read.** Browse [qafiyah.com](https://qafiyah.com), or follow Qafiyah on [X](https://x.com/qafiyahx) and [Telegram](https://t.me/qafiyahx).

**Ask the API.** You need no key and no sign-up:

```bash
curl "https://api.qafiyah.com/v1/poems/random?option=shareText"
```

**Ask an AI assistant.** Add the [MCP server](#mcp-server) to Claude, ChatGPT, or any other MCP client.

## API

`https://api.qafiyah.com/v1` serves read-only JSON for poems, poets, eras, meters, rhymes, themes, poem types, collections, feelings, word endings, and full-text search. To explore it, open the [interactive docs](https://api.qafiyah.com/v1/docs), the [OpenAPI document](https://api.qafiyah.com/v1/openapi.json), or [llms.txt](https://api.qafiyah.com/llms.txt).

| Access   | Limit                                                                                    |
| -------- | ---------------------------------------------------------------------------------------- |
| No key   | 60 requests an hour for each IP address (an IPv6 /64 counts as one IP address)           |
| Free key | 500 requests an hour, at most 10 a second, and at most 1,500 an hour from one IP address |
| Higher   | free, write to [api@qafiyah.com](mailto:api@qafiyah.com)                                 |

To create a key, sign in with Google or GitHub on the [developers page](https://qafiyah.com/developers). Send the key in the `x-api-key` header. The API treats a key that it does not recognize as no key.

Every response, including an error, reports `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset`. A refused request gets 429, and a temporarily overloaded API answers 503. Both come with `Retry-After`. Errors are RFC 9457 problem+json, and the `detail` of a 400 names the wrong parameter.

## MCP server

`https://mcp.qafiyah.com/mcp` lets AI assistants search the catalog and quote it, with a link to each poem on qafiyah.com. It needs no key and no sign-up. It has nine read-only tools: `search`, `list_poems`, `get_poem`, `get_random_poem`, `list_poets`, `get_poet`, `list_terms`, `list_feelings`, and `list_feeling_verses`.

- In Claude, add a custom connector with that URL.
- In ChatGPT, add a connector with that URL.
- In Claude Code, run `claude mcp add --transport http qafiyah https://mcp.qafiyah.com/mcp`.

Each IP address can make 600 calls an hour. The [developers page](https://qafiyah.com/developers) has the same steps in Arabic, and [`apps/mcp/AGENTS.md`](apps/mcp/AGENTS.md) describes the server.

## Data

Postgres is the source of truth. The search indexer builds the search index from it, and the API opens that index from disk. Poet avatars come from Cloudflare R2 at `cdn.qafiyah.com`. Versioned snapshots hold the database dumps ([`data/db/`](data/db/README.md)), the avatar archives ([`data/avatars/`](data/avatars/README.md)), and the verse feelings ([`data/feelings/`](data/feelings/README.md)).

This repo holds the 100-poem sample that `bun run dev` restores. For the full catalog, use the free [API](#api). Only the maintainers use the snapshots ([`data/README.md`](data/README.md)).

## How it works

A request enters through Cloudflare and its tunnel, passes the gateway, and reaches the `web` container. Its nginx sends `qafiyah.com` to the website, `api.qafiyah.com` to the API, and `mcp.qafiyah.com` to the MCP server. The website renders pages on the server and calls the API to do so. The MCP server calls the API for each tool. The API reads records from Postgres and searches its own index on disk. The browser, the website, and the API report errors to Sentry.

```mermaid
flowchart LR
    browser["Browser"] --> cf["Cloudflare edge + Tunnel"]
    assistant["AI assistant"] --> cf
    cf --> gateway["gateway<br/>nginx + ModSecurity CRS"]
    gateway -->|"qafiyah.com<br/>api.qafiyah.com<br/>mcp.qafiyah.com"| web["web<br/>nginx + Astro SSR + React islands"]
    web -->|"api.qafiyah.com<br/>+ SSR /v1 fetch"| api["api<br/>Rust, axum"]
    web -->|"mcp.qafiyah.com"| mcp["mcp<br/>Rust, axum, rmcp"]
    mcp --> api
    api --> db[("Postgres")]
    api --> index[("search index<br/>Tantivy, on disk")]
    indexer["search-indexer<br/>one-shot job"] --> db
    indexer --> index
    browser -->|"errors"| sentry[("Sentry")]
    web -->|"errors"| sentry
    api -->|"errors"| sentry
    browser -->|"page views"| ga[("Google Analytics")]
```

| Part                                                   | Role                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| [`apps/web`](apps/web/AGENTS.md)                       | Server-rendered pages, with React islands for search, the poem and its toolbar, a poet's poem list, and the share button |
| [`apps/api`](apps/api/AGENTS.md)                       | Read-only `/v1` API, its OpenAPI contract generated from the code                                                        |
| [`apps/search-indexer`](apps/search-indexer/AGENTS.md) | One-shot job that builds the search index from Postgres                                                                  |
| [`crates/search`](crates/search/AGENTS.md)             | Index schema and Arabic analysis shared by the two above                                                                 |
| [`crates/corpus`](crates/corpus/AGENTS.md)             | Diesel schema of the corpus database, shared by the API and the indexer                                                  |
| [`apps/mcp`](apps/mcp/AGENTS.md)                       | MCP server for AI assistants, nine read-only tools over the API                                                          |
| [`apps/gateway`](apps/gateway/AGENTS.md)               | The gateway: nginx with ModSecurity and the OWASP rules, in front of `web`. Configuration only                           |
| [`apps/observability`](apps/observability/AGENTS.md)   | Prometheus, Loki, Tempo, Alloy, and Grafana. Configuration only                                                          |
| [`scripts/`](scripts/AGENTS.md)                        | Repo tooling and the CI gate, one `bun run` name per entry point                                                         |

Search reads Arabic the way people type it. Search folds the hamza forms to their base letters, alif maqsura to ya, and ta marbuta to ha. Matching ignores diacritics, and the display keeps them. An exact title always ranks above scattered matches. For the full account, see [`docs/search.md`](docs/search.md).

[`docs/topology.md`](docs/topology.md) maps the whole system, and [`docs/deployment/`](docs/deployment/README.md) covers operations.

## Develop

You need [Bun](https://bun.sh) 1.4.3, a Docker engine ([OrbStack](https://orbstack.dev) or Docker Desktop), [rustup](https://rustup.rs), and Bash 4.4 or later. Install Bun first, then run:

```bash
git clone https://github.com/raaqimorg/qafiyah.git
cd qafiyah
bun install
bun run doctor   # checks every other tool and its version
bun run dev      # the website at http://localhost:4321, the API at http://localhost:8787
```

`bun run doctor` prints the command that fixes each problem it finds, and `bun run dev` runs the same check first. The first run starts Postgres in Docker, restores a 100-poem sample, and builds the search index. You need no `.env` file and no secrets. For everyday commands and troubleshooting, see [`docs/development.md`](docs/development.md).

## Contributing

Report a problem or suggest a change with the [issue forms](https://github.com/raaqimorg/qafiyah/issues/new/choose). To change code:

1. Open an issue.
2. Fork the repo, and branch off the open version branch (`v` and a number, such as `v2`).
3. Run `bun run ci`.
4. Open a pull request into that branch, with `Closes #<issue>` in its description.

[`CONTRIBUTING.md`](.github/CONTRIBUTING.md) gives the full steps. [`AGENTS.md`](AGENTS.md) gives the layout and the rules, written for AI agents and useful to anyone.

## Contact

[Raaqim](https://raaqim.org) maintains Qafiyah.

| For                                                             | Use                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A problem or an idea                                            | The [issue forms](https://github.com/raaqimorg/qafiyah/issues/new/choose) |
| A security report, kept private ([policy](.github/SECURITY.md)) | **Report a vulnerability** on the repository's Security tab               |
| Anything else                                                   | contact@raaqim.org                                                        |

## License

The code is [MIT](LICENSE). [`NOTICE`](NOTICE) lists any third-party material and its terms. The code of conduct is adapted from the [Contributor Covenant](https://www.contributor-covenant.org) 2.1.

<br>

<p align="center" dir="rtl">قَالَ رَسُولُ اللَّهِ ﷺ: «إِنَّ مِنَ الشِّعْرِ حِكْمَةً»<br><sub>رواه البخاري (٦١٤٥)</sub></p>
