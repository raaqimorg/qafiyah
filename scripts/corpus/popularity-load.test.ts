import { describe, expect, test } from 'bun:test';

import { Result } from 'effect';

import { loadSql, pageViewerCountQuery, pageViewerCountRows, sharpJumps } from './popularity-load';

const failureOf = (result: Result.Result<unknown, string>): string =>
  Result.isFailure(result) ? result.failure : '';

describe('pageViewerCountQuery', () => {
  test('starts after the given slug, in the given window, up to the given rows', () => {
    const query = Result.getOrThrow(pageViewerCountQuery('AbCd', 365, 50_000));
    expect(query).toContain("WHERE slug > 'AbCd'");
    expect(query).toContain('INTERVAL 365 DAY');
    expect(query).toContain('LIMIT 50000');
  });

  test('refuses anything that is not a poem slug, so nothing else reaches the query', () => {
    expect(failureOf(pageViewerCountQuery("x' OR 1=1 --", 365, 10))).toContain('not a poem slug');
  });
});

describe('pageViewerCountRows', () => {
  test('reads each slug and its viewer count', () => {
    expect(
      Result.getOrThrow(
        pageViewerCountRows({
          results: [
            ['AbCd', 12],
            ['WxYz', 1],
          ],
        })
      )
    ).toEqual([
      { slug: 'AbCd', viewerCount: 12 },
      { slug: 'WxYz', viewerCount: 1 },
    ]);
  });

  test('refuses an answer without results, or a row without a slug or a count', () => {
    expect(failureOf(pageViewerCountRows({ error: 'x' }))).toContain('no results');
    expect(failureOf(pageViewerCountRows({ results: [['', 3]] }))).toContain('no slug');
    expect(failureOf(pageViewerCountRows({ results: [['AbCd', 0]] }))).toContain('no viewer count');
  });
});

describe('loadSql', () => {
  test('replaces every row in one transaction, through the slugs and their former slugs', () => {
    const sql = loadSql([
      { slug: 'AbCd', viewerCount: 12 },
      { slug: 'WxYz', viewerCount: 1 },
    ]);
    expect(sql.startsWith('BEGIN;\n')).toBe(true);
    expect(sql).toContain('AbCd,12\nWxYz,1\n\\.');
    expect(sql).toContain('DELETE FROM public.poem_popularity;');
    expect(sql).toContain('JOIN public.poem_former_slugs a ON a.slug = v.slug');
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true);
  });
});

describe('sharpJumps', () => {
  test('flags a page whose viewer count grew tenfold past the floor', () => {
    const previous = new Map([
      ['aaaa', 10],
      ['bbbb', 40],
    ]);
    const rows = [
      { slug: 'aaaa', viewerCount: 101 },
      { slug: 'bbbb', viewerCount: 60 },
      { slug: 'cccc', viewerCount: 50 },
      { slug: 'dddd', viewerCount: 49 },
    ];
    expect(sharpJumps(previous, rows)).toEqual([
      { slug: 'aaaa', before: 10, after: 101 },
      { slug: 'cccc', before: 0, after: 50 },
    ]);
  });
});
