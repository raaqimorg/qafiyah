# Web Agent Guide

This is the frontend for the qafiyah.com Arabic poetry catalog: Astro with server-side rendering (`output: 'server'`), and React islands. Pages fetch from `apps/api` through a typed OpenAPI client. A few components hydrate in the browser for interaction: search, the random poem, the poem with its reading toolbar, and the share button on poet pages.

## Shape

- `pages/` holds the file-based routes.
  - `.astro` files render HTML. `.xml.ts` and `.txt.ts` files generate the sitemaps, `robots.txt`, and `llms.txt`.
  - List and detail pages fetch through `lib/server/*`. When the result is "not found", they call `Astro.rewrite('/404')`.
  - `developers.astro` is the developers page. It links to the sign-in for an API key (the keys live in `account/`), and shows how to add the MCP server to Claude, ChatGPT, and Claude Code.
- `lib/server/` is for the server only.
  - `client.ts` is `apiServer`, with the internal API URL.
  - `call-api.ts` holds `callApi`, `unwrap`, `findInLocale`, and `isNotFoundStatus`. Every fetcher below is built from this pattern: retry, not found, or throw. A fetcher is `find*` when it can return `null`, `get*` when a miss is an error, `list*` for a list or a page, and `count*` for a count.
  - `cache.ts` holds the Cache-Control builders.
  - There is one file for each resource: `poems`, `poets`, `taxonomies`, `collections`, `feelings`, and `word-endings`. `sitemap/` holds the sitemap XML (`xml.ts`), the walk over pages of slugs (`slug-pages.ts`), and the URLs of the translated sitemaps (`locale-urls.ts`). `search-filter-options` builds the search filters of the home page from the taxonomy lists, at render time. When it fails, the page is not cached.
  - `account/` holds the account and sign-in code: `client.ts` (`accountFetch`), `types.ts` (the account API shapes), `session.ts`, `new-api-key-cookie.ts`, `current-user-response.ts`, and `oauth/`.
- `lib/api/` holds the client that the server and the browser share.
  - `schema-types.ts` re-exports the API types under their generated names (`Poem`, `PoemSummary`, `TermStats`, `PoemSummaryPage`, and so on). Do not declare a DTO by hand when the schema already has it.
  - `browser-client.ts` (`apiBrowser`) is the same-origin client without a key. The islands use it in place of `lib/server/client.ts`.
  - `proxy/allowlist.ts` and `proxy/handler.ts` are behind the `/api/v1/[...path]` route that it calls.
- `lib/generated/`: nothing here is written by hand (see "Generated files" in `docs/code-conventions.md`). There is one subfolder for each source:
  - `openapi/schema.gen.ts`, from `apps/api/generated/openapi/openapi.json`. Generate it again with `bun run openapi:types`.
  - `well-known/well-known.gen.ts`, from the `well-known/*` templates. Generate it again with `bun run well-known:generate`.

  Do not edit these files. Run the script, and commit the diff.

- `components/ui/` holds the design-system primitives: `Icon`, `Button`, `Card`, `Toolbar`, `Popover`, `DropdownMenu`, `textLinkVariants`, `Input`, `Badge`, `avatarVariants`, `BRAND_MARKS`, and `noticeVariants`. Build every control from them, or from their `*Variants` class functions in `.astro` files.
  - `Button` has the variants `default`, `outline`, `ghost`, `subtle`, `plain` (an icon inside a text field, whose hover and press change only its color, so no fill covers the field's line), `destructive-outline`, `toggle` (an outlined filter toggle), and `chip` (a taxonomy link that marks the current page through `aria-current`). An icon-only button is `Button` with `size="icon"` and `variant="subtle"`, and it needs an `aria-label`. The `pressed` prop sets `aria-pressed`, and `ghost` and `subtle` fill from that state. Do not write `aria-pressed` by hand.
  - `Button` is one line high and does not wrap (`whitespace-nowrap`). A button with a long label adds `h-auto min-h-control-md whitespace-normal py-2 text-center` (`SEARCH_TOOLS.button`, `ACTION_WRAP` in `pages/404.astro`).
  - `cardVariants` draws every card: `row` (a bordered, interactive list card), `boxed`, `panel`, `popover`, and `dialog`. `interactive: true` adds the hover and press fills and the focus ring, for a card that is itself the link; `interactive: 'pointer'` adds only the fills, for a card that is clickable by pointer but whose links take the focus. `LIST_ROW` in `design-tokens.ts` is a different thing: a flat row with a divider, for the API key and usage lists.
  - `Badge` is a metadata `span`: `outline` (the default) for eras, counts, and the plan name, and `brand` for a callout. It wraps its text inside its row. Callers pass no classes to it. To bound its width, wrap it in a `span` (see `ListCard`).
  - `noticeVariants` frames a message: `danger` for a failure and `brand` for a one-time message, such as a new API key. It takes `tone`, not `variant`.
  - `Icon` renders a lucide icon or a brand mark from `BRAND_MARKS`, in React and in `.astro` files alike, at `xs`, `sm`, `md`, `lg`, or `xl`.
  - `textLinkVariants()` has five variants: `inline` and `quiet` for links in text, `subtle` for clear actions, and `nav` and `menu` for the site navigation, which mark the current page through `aria-current`. The `tone` option (`muted`, `danger`, `current`) sets the color of a link. Never override a link color with a class. A link in running text wraps anywhere, so a long address stays inside its column.
  - Write every in-text link with `textLinkVariants()`.
  - `Input` has the `box` variant (also the `Select` trigger) and the `underline` variant for the search fields. The underline variant shows focus by thickening its bottom border to 2 px in `text`, not with `focus-ring`; that is the one control without the ring.
  - `PreviousNext` draws every previous and next pair, from pagination to the previous and next poems. A pair with titles stacks below `sm`. The disabled side is a dimmed `span` with `aria-hidden`.
  - A disabled control uses `opacity-50` and `pointer-events-none`, never `cursor-not-allowed`.
  - Text that has no fixed length takes `wrap-anywhere` and `min-w-0`, and a row that can run out of room takes `flex-wrap`. Text that must stay on one line ends in an ellipsis through `truncate-ink`. A list title wraps to two lines and then ends in an ellipsis through `line-clamp-ink-2`. Test at 200% text size and at 280 px.
  - A link that opens a new tab spreads `NEW_TAB_LINK` and ends with `NewTabIcon` (`components/ui/new-tab.tsx`). Both point at the one hidden "opens in a new tab" note in the layout. Markdown pages get the same from `rehype-external-links` in `astro.config.mjs`, so write their outside links as plain Markdown links.
  - `scrollbar-none` is the one way to hide a scrollbar. `cn` knows every token of `globals.css` (sizes, spacing, radius, shadow, leading, durations) and every custom utility that stands in for one Tailwind class (`truncate-ink`, `line-clamp-ink-2`). The composite utilities (`focus-ring`, `stretched-link`, `prose-body`, `sponsor-beam`) replace no single class, so `cn` keeps them beside any other class. Tailwind does not scan `*.test.*` files for classes.
  - They read the tokens in `styles/globals.css`: control heights `h-control-sm`, `h-control-md` (44 px), and `h-control-lg`; icon sizes `--icon-xs` to `--icon-xl`; the widths `max-w-(--container-reading)` for text pages, `max-w-(--container-wide)` for the frame and lists, `max-w-(--container-prose)` for paragraphs, and `max-w-(--container-form)` for the sign-in form; and the tints `bg-brand-soft` and `bg-brand-muted`. `cn` in `lib/class-names.ts` knows these tokens, so a later class replaces an earlier one. Guard tests fail on a break of these rules: `styles/arbitrary-values.test.ts` (Tailwind's default containers, weights, shadows, large radii, and palette), `styles/spacing.test.ts`, `styles/motion.test.ts`, `styles/prose-body.test.ts`, `styles/states.test.ts` (the contrast of every text color on the four surfaces, 4.5:1 each), `lib/i18n/messages/unused-keys.test.ts` (a message key that no code reads), and `components/prose/prose-pairs.test.ts`.
  - `components/ui/popover.tsx` and `components/ui/command.tsx` come from shadcn (`bunx shadcn add`, with `components.json`), with its tokens swapped for ours. `Select` builds on them; add other shadcn pieces the same way instead of writing a widget by hand. `PopoverContent` and `DropdownMenuContent` take `arrow` to draw Radix's arrow toward the button that opened them (the footer menus); with it, the content scrolls inside an inner box so the arrow is not clipped.
  - On a touch screen every control and text link has a hit area of at least 44 px. Inputs, the combobox, and toggles draw their boundary with `border-border-strong` (3:1 against the surface); `border-border` is for dividers, cards, and badges.
- `styles/design-tokens.ts` holds the class recipes that pages share:
  - `HEADING`: `page`, `section`, `group`, `panel`, and `label`. Every visible heading takes one of them, except the poem title and the title of an error page (`components/layout/error-page.astro`).
  - `PROSE`: the frame, paragraph, caption, list, note, and code of the long-copy pages (about, developers, privacy, terms, sponsorship, the account page, and the poet bio). Paragraphs stop at `--container-prose` and use `leading-prose` (1.8), the one line height outside the type scale. The Markdown pages get the same look from the `prose-body` utility in `globals.css`, which a test keeps in step with `PROSE`, `HEADING`, and `textLinkVariants()`.
  - `LIST_ROW` for the plain divided rows of the API key and usage limit lists.
  - `SEARCH_TOOLS` for the row of tool buttons under a search field, and `HOME_SPACER` and `LOGO_LINK` for the home page and the logo.
  - The English and Arabic files of one prose component (`components/prose/*/ar.astro` and `en.astro`) keep the same tags and classes. `prose-pairs.test.ts` compares them. The numbers and URLs they share live in `components/prose/developer-docs.ts`.
- `ui-extended/` holds composed pieces built from them: `ListCard`, `SearchInput`, `Select`, `StateMessage`, and `ArabicRuns`. `StateMessage` is the one loading, empty, and error state; a page that updates in place announces its own changes in one `role="status"` region. `ArabicRuns` puts `lang="ar"` on the Arabic words inside an English string.
  - `Select` has one mode: multiple selection with an "all" option. It opens on the arrow keys, moves with `Home` and `End`, and its listbox has a name. `FilterGrid` and `FilterSelect` (`search/filters.tsx`) hold the props that every filter shares.
  - `SearchInput` exports `SEARCH_INPUT_ATTRIBUTES`. Every search field spreads it. The home page shell is `SearchShell` in `search-container.tsx`, so the page without JavaScript and the island draw the same markup.
- `components/copy-button-script.astro` is the one script for every copy button. A button with `data-copy="<text>"` copies that text. `data-copied-label` and `data-failed-label` name the two results. An icon button keeps its `aria-label`, and a text button swaps its text. The script adds one `role="status"` region when the page loads, announces each result there, and empties it when the result ends. Put it in the `head` slot of every page that has a copy button.
- `lib/poems/poem-title.ts` holds `cleanPoemTitle`, the one place that strips the quote marks from a poem title. Cards, links, the page heading, and the JSON-LD use it. `search/` is the search island (React Query, with URL state in `nuqs`). `layout/` is the page frame, with the `is:inline` scripts that run before hydration (see the "Web" section of `docs/exceptions.md`).
- `lib/settings/` stores the color scheme in the browser (localStorage, versioned). The footer menu labeled "Theme" (system, light, dark) is the only place that changes it. The toolbar's font size, spacing, and diacritics are page state in `PoemDisplay`, and reset on every load (limits in `lib/poems/poem-scale.ts`).
- Fonts are fixed for each language, with no picker. The interface is IBM Plex Sans Arabic in both languages (its Latin is IBM Plex Sans), as `font-sans`. Poem text (`font-poem`: titles, verses, feeling verses, search snippets) is KFGQPC Uthman Taha Naskh on Arabic pages and Source Serif 4 on English pages, chosen by `:root:lang(en)` in `styles/globals.css`. KFGQPC is a plain `@font-face` in `globals.css`, with `size-adjust: 112%` (see `docs/exceptions.md`). English pages set their own `--verse-size` and `--poem-title-size` at each breakpoint, on steps the rest of the type scale already uses. The layout preloads Plex and the page language's poem face at weight 400.
- `lib/observability/` holds these parts:
  - the Sentry reporting. `src/middleware.ts` runs four middlewares in order: the locale routing (`lib/server/route-locale.ts`), the strip of Sentry's trace tags from cached pages (see `docs/exceptions.md`), Sentry's request handler, and the request timing.
  - the browser side of Sentry, in `sentry.client.config.js`. It reports nothing from browsers below the build target in `astro.config.mjs`. It reports only errors thrown in our bundled `/_astro/` scripts, so errors in inline scripts, and in scripts that a browser, an in-app browser, or an extension adds to the page, are dropped.
  - the check for transient network errors, which controls the server-side retry in `lib/server/call-api.ts`
  - the request timing. `src/middleware.ts` times every request that reaches Astro, to the end of its body (`request-timing.ts`). It records the time by method, route pattern, and status, into an OpenTelemetry exponential histogram (`request-metrics.ts`). The histogram is pushed every 15 seconds to `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`. Only compose sets that variable, so `bun run dev` and the tests record nothing. What reads it is in `apps/observability/AGENTS.md`.
- `lib/analytics/capture-event.ts` sends a PostHog event. It does nothing until PostHog starts, which happens only in release builds (`components/layout/posthog.astro`).
  - `search_completed`: once for each search, with the result counts and the filter counts. It carries the search text only when the search finds nothing.
  - `random_poem_requested`: a press on the random poem button.
  - `setting_changed`: a change of the color scheme (`color_scheme`), or one step of the poem font size or spacing.
  - `content_shared`: a press on a network in the share sheet of a poem, a poet, or selected verses, with the network. A share of selected verses as an image sends `image` as the network.
- `lib/arabic.ts` holds text helpers for Arabic: digit conversion, the agreement of singular, dual, and plural nouns, and input sanitization.
- `lib/seo/` holds the metadata and JSON-LD builders for each route type.
- `assets/images/` holds the images that pages show or link, imported so that the build gives each one a content-named URL under `/_astro/`. `public/` keeps a copy of `logo.svg`, `open-graph.png`, `organization-logo.png`, and `apple-touch-icon.png` at its fixed name, for links from outside the site. Change both copies together.
- Every language uses the same pages: the middleware in `lib/server/route-locale.ts` serves `/en/x` with the page file of `/x`. `lib/i18n/` holds the locale helpers, the hreflang builder, and the message catalogs. The fetchers in `lib/server/` take a `locale`, and `lib/server/published-locales.ts` reads `GET /v1/locales`. The rules are in `docs/i18n.md`.

## Deliberate, non-obvious behavior

See the "Web" section of `docs/exceptions.md`.

## Everything else

The navigation, the footer, the PostHog setup, the generation of the sitemaps, `robots.txt`, and `llms.txt`, and the Tailwind design tokens (`styles/design-tokens.ts`) are ordinary Astro and React plumbing. Each has one file, and nothing in them is unexpected.
