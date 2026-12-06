import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { loadSql, pageViewersQuery, pageViewersRows, type PageViewers } from './popularity-load';

const QUERY_URL = 'https://us.posthog.com/api/projects/478049/query/';
const WINDOW_DAYS = 365;
const PAGE_ROWS = 50_000;
const DIR = 'reports/corpus/popularity';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function page(key: string, afterSlug: string): Promise<PageViewers[]> {
  const response = await fetch(QUERY_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: { kind: 'HogQLQuery', query: pageViewersQuery(afterSlug, WINDOW_DAYS, PAGE_ROWS) },
    }),
  });
  if (!response.ok) fail(`PostHog answered ${response.status}: ${await response.text()}`);
  return pageViewersRows(await response.json());
}

const key = process.env['POSTHOG_PERSONAL_API_KEY'] ?? '';
if (key === '') fail('POSTHOG_PERSONAL_API_KEY is not set, run bun run secrets:pull');

const rows: PageViewers[] = [];
for (let batch = await page(key, ''); batch.length > 0;) {
  rows.push(...batch);
  const last = batch.at(-1);
  batch = batch.length < PAGE_ROWS || last === undefined ? [] : await page(key, last.slug);
}

mkdirSync(DIR, { recursive: true });
const out = join(DIR, 'poem-popularity.sql');
await Bun.write(out, loadSql(rows));
const viewers = rows.reduce((sum, row) => sum + row.viewers, 0);
console.log(`${rows.length} poem pages, ${viewers} viewers in all, written to ${out}`);
