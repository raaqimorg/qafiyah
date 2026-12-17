import { PRODUCTION_DOMAIN } from '@qafiyah/config';

const SLUG = /^[A-Za-z]{4}$/;

export type PageViewerCount = {
  readonly slug: string;
  readonly viewerCount: number;
};

export function pageViewerCountQuery(afterSlug: string, days: number, limit: number): string {
  if (afterSlug !== '' && !SLUG.test(afterSlug)) throw new Error(`not a poem slug: ${afterSlug}`);
  return `
SELECT slug, count(DISTINCT person_id) AS viewer_count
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

export function pageViewerCountRows(body: unknown): PageViewerCount[] {
  if (typeof body !== 'object' || body === null || !('results' in body))
    throw new TypeError('the query answer has no results');
  const { results } = body;
  if (!Array.isArray(results)) throw new TypeError('the query results are not a list');
  return results.map((row: unknown) => {
    if (!Array.isArray(row)) throw new TypeError('a result row is not a list');
    const [slug, viewerCount]: unknown[] = row;
    if (typeof slug !== 'string' || !SLUG.test(slug))
      throw new TypeError('a result row has no slug');
    if (typeof viewerCount !== 'number' || !Number.isInteger(viewerCount) || viewerCount < 1)
      throw new TypeError(`the slug ${slug} has no viewer count`);
    return { slug, viewerCount };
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
  rows: readonly PageViewerCount[]
): ViewerJump[] {
  return rows.flatMap((row) => {
    const before = previous.get(row.slug) ?? 0;
    const sharp =
      row.viewerCount >= JUMP_FLOOR && row.viewerCount > JUMP_FACTOR * Math.max(before, 1);
    return sharp ? [{ slug: row.slug, before, after: row.viewerCount }] : [];
  });
}

export function loadSql(rows: readonly PageViewerCount[]): string {
  const data = rows.map((row) => `${row.slug},${row.viewerCount}\n`).join('');
  return [
    'BEGIN;',
    'CREATE TEMP TABLE page_viewer_counts (slug text PRIMARY KEY, viewer_count integer NOT NULL) ON COMMIT DROP;',
    'COPY page_viewer_counts FROM STDIN WITH (FORMAT csv);',
    `${data}\\.`,
    'DELETE FROM public.poem_popularity;',
    'INSERT INTO public.poem_popularity (poem_id, viewer_count)',
    'SELECT poem_id, sum(viewer_count)::integer FROM (',
    '  SELECT p.id AS poem_id, v.viewer_count FROM page_viewer_counts v JOIN public.poems p ON p.slug = v.slug',
    '  UNION ALL',
    '  SELECT a.poem_id, v.viewer_count FROM page_viewer_counts v JOIN public.poem_former_slugs a ON a.slug = v.slug',
    ') AS mapped',
    'GROUP BY poem_id;',
    'COMMIT;',
    '',
  ].join('\n');
}
