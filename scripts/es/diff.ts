#!/usr/bin/env bun

import { compareCase, verdictOf } from './compare-runs';
import { type CaseResult, median } from './relevance-score';

import type { Snapshot } from './types';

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
      console.log(`overlap ${entry.overlap.toFixed(2)} ${entry.id}: ${entry.q}`);
    }
  }
  for (const entry of verdicts) {
    if (!entry.isTotalClose) {
      const was = before.find((result) => result.id === entry.id);
      const now = byId.get(entry.id);
      console.log(
        `total ${entry.id}: poems ${was?.poemsTotal} -> ${now?.poemsTotal}, poets ${was?.poetsTotal} -> ${now?.poetsTotal}`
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
    const times = results.map((result) => result.ms);
    console.log(
      `${name}: p50 ${percentile(times, 0.5)} ms, p95 ${percentile(times, 0.95)} ms, median ${median(times)} ms`
    );
  }
  return verdict.passed;
}

if (process.argv[2] === '--runs') {
  const [beforePath, afterPath] = [process.argv[3], process.argv[4]];
  if (!beforePath || !afterPath) {
    console.error('usage: bun scripts/es/diff.ts --runs <baseline.json> <candidate.json>');
    process.exit(1);
  }
  process.exit((await compareRuns(beforePath, afterPath)) ? 0 : 1);
}

const [leftPath, rightPath] = [process.argv[2], process.argv[3]];
if (!leftPath || !rightPath) {
  console.error('usage: bun scripts/es/diff.ts <baseline.json> <candidate.json>');
  process.exit(1);
}

const left = (await Bun.file(leftPath).json()) as Snapshot;
const right = (await Bun.file(rightPath).json()) as Snapshot;

const differences: string[] = [];

function compareJson(label: string, a: unknown, b: unknown): void {
  const before = JSON.stringify(a, null, 1);
  const after = JSON.stringify(b, null, 1);
  if (before === after) return;
  differences.push(`${label} differs`);
  const leftLines = before.split('\n');
  const rightLines = after.split('\n');
  const max = Math.max(leftLines.length, rightLines.length);
  let shown = 0;
  for (let i = 0; i < max && shown < 12; i++) {
    if (leftLines[i] !== rightLines[i]) {
      differences.push(
        `    - ${leftLines[i] ?? '(absent)'}`,
        `    + ${rightLines[i] ?? '(absent)'}`
      );
      shown++;
    }
  }
}

for (const leftAlias of left.aliases) {
  const rightAlias = right.aliases.find((entry) => entry.alias === leftAlias.alias);
  if (!rightAlias) {
    differences.push(`alias ${leftAlias.alias} missing from candidate`);
    continue;
  }

  compareJson(`${leftAlias.alias} settings`, leftAlias.settings, rightAlias.settings);
  compareJson(`${leftAlias.alias} mappings`, leftAlias.mappings, rightAlias.mappings);

  if (leftAlias.docCount !== rightAlias.docCount) {
    differences.push(
      `${leftAlias.alias} doc count: ${leftAlias.docCount} -> ${rightAlias.docCount}`
    );
  }

  const rightById = new Map(rightAlias.docs.map((doc) => [doc.id, doc.hash]));
  const missing: string[] = [];
  const changed: string[] = [];
  for (const doc of leftAlias.docs) {
    const candidate = rightById.get(doc.id);
    if (candidate === undefined) missing.push(doc.id);
    else if (candidate !== doc.hash) changed.push(doc.id);
    rightById.delete(doc.id);
  }
  const added = [...rightById.keys()];

  if (missing.length > 0) {
    differences.push(
      `${leftAlias.alias}: ${missing.length} docs missing, e.g. ${missing.slice(0, 5).join(', ')}`
    );
  }
  if (added.length > 0) {
    differences.push(
      `${leftAlias.alias}: ${added.length} docs added, e.g. ${added.slice(0, 5).join(', ')}`
    );
  }
  if (changed.length > 0) {
    differences.push(
      `${leftAlias.alias}: ${changed.length} docs changed, e.g. ${changed.slice(0, 10).join(', ')}`
    );
  }
}

if (differences.length > 0) {
  console.error('Snapshots differ:\n');
  for (const line of differences) console.error(`  ${line}`);
  console.error('');
  process.exit(1);
}

const total = left.aliases.reduce((sum, alias) => sum + alias.docCount, 0);
console.log(`Snapshots identical: ${left.aliases.length} aliases, ${total} documents.`);
