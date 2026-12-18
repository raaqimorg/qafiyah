# Analytics

The website measures use with Google Analytics 4 (property stream `qafiyah`, measurement ID `G-V1K1FNY8WF`). Only builds that carry a release load the Google tag (`components/layout/google-analytics.astro`), so dev servers and local Docker builds send nothing.

## Consent

- The head sets Consent Mode defaults before the tag loads: analytics cookies denied in the EU (with its territories that have their own country code, such as Réunion and Åland), the UK, Iceland, Liechtenstein, Norway, and Switzerland (`lib/analytics/consent.ts`), and granted elsewhere. Ad storage, ad user data, and ad personalization are denied everywhere.
- Visitors from those countries see a banner. `/api/consent` reads `CF-IPCountry` and answers `no-store`. A saved choice (`localStorage`, `qafiyah:analytics-consent`) updates consent before the first page view. The answer from `/api/consent` is kept for the browser session (`sessionStorage`, `qafiyah:consent-required`), so a visitor asks once a visit, and asks again on the next visit, from wherever they are then. A failed check shows no banner, and the region default keeps analytics cookies denied.
- Allow and Don't allow have the same style, so refusing is as easy as allowing. Allow sits on the right in both languages.
- "Cookie settings" in the More menu opens the banner again. The menu shows it only when this visit's `/api/consent` answer says consent is required, so other visitors never see it. Choosing Don't allow there also deletes the `_ga` cookies that an earlier Allow left.
- Until a visitor allows cookies, GA4 receives cookieless pings and models them.

## Events

Every event carries the page's address. GA4's enhanced measurement adds `page_view`, `scroll`, outbound `click`, and `file_download`.

| Event                          | When                                                            | Parameters                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `page_view` (sent by the site) | the poet page's poem list changes, or a feelings page morphs in | `page_location`, `page_title`                                                                                                     |
| `search`                       | a home search settles                                           | `search_term`, `poem_result_count`, `poet_result_count`, `has_results`, `is_exact`, and one `*_filter_count` for each filter kind |
| `select_content`               | a search result is opened                                       | `content_type` (`poem` or `poet`), `content_id` (slug), `position`                                                                |
| `load_more_results`            | "Load more" in search                                           | `loaded`                                                                                                                          |
| `share`                        | a share sheet row is used                                       | `method` (network or `image`), `content_type` (`poem`, `quote`, or `poet`), `item_id` (path)                                      |
| `copy_poem`                    | the copy button, or a copy of selected verses                   | `method` (`button` or `selection`)                                                                                                |
| `copy_snippet`                 | a copy button on the developers or account pages                | none                                                                                                                              |
| `setting_change`               | color scheme, font size, verse spacing, or diacritics           | `setting` (`color_scheme`, `poem_font_size`, `poem_verse_spacing`, `diacritics`), `value`                                         |
| `random_poem`                  | the random poem button                                          | none                                                                                                                              |
| `menu_link_click`              | a link or Cookie settings in the More menu                      | `link_group`, `link_url`                                                                                                          |
| `language_switch`              | Switch language                                                 | `to_locale`                                                                                                                       |
| `consent_choice`               | a choice in the consent banner                                  | `choice`                                                                                                                          |
| `poet_biography_toggle`        | the poet biography's show more                                  | `expanded`                                                                                                                        |

`lib/analytics/track-event.ts` sends them. Names follow Google's recommended events where one exists (`search`, `select_content`, `share`).

## GA4 Admin settings

Set these in the GA4 property. The site depends on them.

1. Data streams, `qafiyah`, Enhanced measurement:
   - Page views, Advanced: turn off "Page changes based on browser history events". The home search rewrites `?q=` as the reader types, and each rewrite would count as a page view. The site sends its own `page_view` where a page changes without a load.
   - Turn off "Site search". The `search` event covers it, with filters and result counts.
2. Custom definitions: register each event parameter above as an event-scoped custom dimension, except `search_term`, `method`, `page_location`, and `page_title`, which GA4 already has. Register `poem_result_count`, `poet_result_count`, `loaded`, and `position` as custom metrics.
3. Data retention: set event data to 14 months.
4. Data collection: keep Google signals on. It adds the age, gender, and interest reports. GA4 then hides report rows with small user counts. The tag sends signals data to `www.google.com`, so the site's `connect-src` lists it (`apps/web/nginx-csp.conf`).
5. Key events: mark `share` and `copy_poem`.

## Popularity

Search ranking reads poem popularity from PostHog's page view history (`bun run corpus:pull-popularity`, see `docs/domain.md`). The site stopped sending to PostHog in version 39. The pull keeps working on that history until it moves to the GA4 Data API.
