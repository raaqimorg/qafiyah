import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  loadSql,
  pageViewerCountQuery,
  pageViewerCountRows,
  sharpJumps,
  type PageViewerCount,
} from './popularity-load';

const QUERY_URL = 'https://us.posthog.com/api/projects/478049/query/';
const WINDOW_DAYS = 365;
const PAGE_ROWS = 50_000;
const DIR = 'reports/corpus/popularity';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function page(key: string, afterSlug: string): Promise<PageViewerCount[]> {
  const response = await fetch(QUERY_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: { kind: 'HogQLQuery', query: pageViewerCountQuery(afterSlug, WINDOW_DAYS, PAGE_ROWS) },
    }),
  });
  if (!response.ok) fail(`PostHog answered ${response.status}: ${await response.text()}`);
  return pageViewerCountRows(await response.json());
}

const key = process.env['POSTHOG_PERSONAL_API_KEY'] ?? '';
if (key === '') fail('POSTHOG_PERSONAL_API_KEY is not set, run bun run secrets:pull');

const rows: PageViewerCount[] = [];
for (let batch = await page(key, ''); batch.length > 0;) {
  rows.push(...batch);
  const last = batch.at(-1);
  batch = batch.length < PAGE_ROWS || last === undefined ? [] : await page(key, last.slug);
}

mkdirSync(DIR, { recursive: true });
const snapshot = Bun.file(join(DIR, 'poem-popularity.json'));
const previous = new Map<string, number>(
  (await snapshot.exists())
    ? ((await snapshot.json()) as PageViewerCount[]).map((row) => [row.slug, row.viewerCount])
    : []
);
const jumps = sharpJumps(previous, rows);
if (jumps.length > 0 && !process.argv.includes('--accept-jumps')) {
  for (const jump of jumps) console.error(`${jump.slug}: ${jump.before} → ${jump.after} viewers`);
  fail(
    `${jumps.length} poem pages jumped sharply since the last pull. Check them in PostHog, then run again with --accept-jumps.`
  );
}
const out = join(DIR, 'poem-popularity.sql');
await Bun.write(out, loadSql(rows));
await Bun.write(snapshot, `${JSON.stringify(rows)}\n`);
const viewerCount = rows.reduce((sum, row) => sum + row.viewerCount, 0);
console.log(`${rows.length} poem pages, ${viewerCount} viewers in all, written to ${out}`);
