import { PRODUCTION_DOMAIN } from '@qafiyah/config';

const SLUG = /^[A-Za-z]{4}$/;

export type PageViewers = {
  readonly slug: string;
  readonly viewers: number;
};

export function pageViewersQuery(afterSlug: string, days: number, limit: number): string {
  if (afterSlug !== '' && !SLUG.test(afterSlug)) throw new Error(`not a poem slug: ${afterSlug}`);
  return `
SELECT slug, count(DISTINCT person_id) AS viewers
FROM (
    SELECT
        extract(properties.$pathname, '^/poems/([A-Za-z]{4})/?$') AS slug,
        person_id
    FROM events
    WHERE event = '$pageview'
        AND timestamp > now() - INTERVAL ${days} DAY
        AND properties.$host = '${PRODUCTION_DOMAIN}'
        AND NOT isLikelyBot(properties.$raw_user_agent)
)
WHERE slug > '${afterSlug}'
GROUP BY slug
ORDER BY slug
LIMIT ${limit}`;
}

export function pageViewersRows(body: unknown): PageViewers[] {
  if (typeof body !== 'object' || body === null || !('results' in body))
    throw new TypeError('the query answer has no results');
  const { results } = body;
  if (!Array.isArray(results)) throw new TypeError('the query results are not a list');
  return results.map((row: unknown) => {
    if (!Array.isArray(row)) throw new TypeError('a result row is not a list');
    const [slug, viewers]: unknown[] = row;
    if (typeof slug !== 'string' || !SLUG.test(slug))
      throw new TypeError('a result row has no slug');
    if (typeof viewers !== 'number' || !Number.isInteger(viewers) || viewers < 1)
      throw new TypeError(`the slug ${slug} has no viewer count`);
    return { slug, viewers };
  });
}

export type ViewerJump = {
  readonly slug: string;
  readonly before: number;
  readonly after: number;
};

const JUMP_FACTOR = 10;
const JUMP_FLOOR = 50;

export function sharpJumps(
  previous: ReadonlyMap<string, number>,
  rows: readonly PageViewers[]
): ViewerJump[] {
  return rows.flatMap((row) => {
    const before = previous.get(row.slug) ?? 0;
    const sharp = row.viewers >= JUMP_FLOOR && row.viewers > JUMP_FACTOR * Math.max(before, 1);
    return sharp ? [{ slug: row.slug, before, after: row.viewers }] : [];
  });
}

export function loadSql(rows: readonly PageViewers[]): string {
  const data = rows.map((row) => `${row.slug},${row.viewers}\n`).join('');
  return [
    'BEGIN;',
    'CREATE TEMP TABLE page_viewers (slug text PRIMARY KEY, viewers integer NOT NULL) ON COMMIT DROP;',
    'COPY page_viewers FROM STDIN WITH (FORMAT csv);',
    `${data}\\.`,
    'DELETE FROM public.poem_popularity;',
    'INSERT INTO public.poem_popularity (poem_id, viewers)',
    'SELECT poem_id, sum(viewers)::integer FROM (',
    '  SELECT p.id AS poem_id, v.viewers FROM page_viewers v JOIN public.poems p ON p.slug = v.slug',
    '  UNION ALL',
    '  SELECT a.poem_id, v.viewers FROM page_viewers v JOIN public.poem_aliases a ON a.slug = v.slug',
    ') AS mapped',
    'GROUP BY poem_id;',
    'COMMIT;',
    '',
  ].join('\n');
}
