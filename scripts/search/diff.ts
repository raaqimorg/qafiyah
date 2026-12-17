#!/usr/bin/env bun

import { compareCase, verdictOf } from './compare-runs';
import { type CaseResult, median } from './relevance-score';

const LOW_OVERLAP = 0.5;

function percentile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
}

function rank(value: number | null): string {
  return value === null ? 'none' : String(value);
}

function printBarLine(name: string, isPassed: boolean, detail = ''): void {
  console.log(`${isPassed ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`);
}

async function compareRuns(beforePath: string, afterPath: string): Promise<boolean> {
  const before = (await Bun.file(beforePath).json()) as readonly CaseResult[];
  const after = (await Bun.file(afterPath).json()) as readonly CaseResult[];
  const byId = new Map(after.map((result) => [result.id, result]));
  const verdicts = before.flatMap((result) => {
    const candidate = byId.get(result.id);
    if (candidate === undefined) throw new Error(`${afterPath} has no case ${result.id}`);
    return [compareCase(result, candidate)];
  });
  for (const entry of verdicts) {
    if (entry.outcome !== 'same') {
      console.log(
        `${entry.outcome} ${entry.id}: ${rank(entry.rankBefore)} -> ${rank(entry.rankAfter)}`
      );
    }
  }
  for (const entry of verdicts) {
    if (entry.overlap < LOW_OVERLAP) {
      console.log(`overlap ${entry.overlap.toFixed(2)} ${entry.id}: ${entry.query}`);
    }
  }
  for (const entry of verdicts) {
    if (!entry.isTotalClose) {
      const was = before.find((result) => result.id === entry.id);
      const now = byId.get(entry.id);
      console.log(
        `total ${entry.id}: poems ${was?.poemTotalCount} -> ${now?.poemTotalCount}, poets ${was?.poetTotalCount} -> ${now?.poetTotalCount}`
      );
    }
  }
  const verdict = verdictOf(verdicts);
  const count = (outcome: string): number =>
    verdicts.filter((entry) => entry.outcome === outcome).length;
  printBarLine('1 ranking', verdict.ranking, `${count('win')} wins, ${count('loss')} losses`);
  printBarLine('2 poets', verdict.poets);
  printBarLine('3 overlap', verdict.overlap, `mean ${verdict.meanOverlap.toFixed(3)}`);
  printBarLine('4 totals', verdict.totals);
  printBarLine(
    '5 snippets',
    verdict.snippets,
    `${(verdict.snippetShare * 100).toFixed(1)}% identical`
  );
  for (const [name, results] of [
    ['baseline', before],
    ['candidate', after],
  ] as const) {
    const times = results.map((result) => result.milliseconds);
    console.log(
      `${name}: p50 ${percentile(times, 0.5)} ms, p95 ${percentile(times, 0.95)} ms, median ${median(times)} ms`
    );
  }
  return verdict.passed;
}

const [beforePath, afterPath] = [process.argv[2], process.argv[3]];
if (!beforePath || !afterPath) {
  console.error('usage: bun run search:diff <baseline.json> <candidate.json>');
  process.exit(1);
}
process.exit((await compareRuns(beforePath, afterPath)) ? 0 : 1);
