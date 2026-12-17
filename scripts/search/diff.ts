#!/usr/bin/env bun

import { Console, Effect, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { readJson } from '../lib/json';
import { runScript } from '../lib/run-script';

import { compareCase, verdictOf } from './compare-runs';
import { CaseResult, median } from './relevance-score';

const LOW_OVERLAP = 0.5;

function percentile(values: readonly number[], share: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
}

function rank(value: number | null): string {
  return value === null ? 'none' : String(value);
}

const barLine = (name: string, isPassed: boolean, detail = ''): string =>
  `${isPassed ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`;

const Results = Schema.Array(CaseResult);

const report = (before: readonly CaseResult[], after: readonly CaseResult[], afterPath: string) =>
  Effect.gen(function* () {
    const byId = new Map(after.map((result) => [result.id, result]));
    const missing = before.find((result) => !byId.has(result.id));
    if (missing !== undefined) {
      return yield* new CheckFailed({ message: `${afterPath} has no case ${missing.id}` });
    }
    const verdicts = before.flatMap((result) => {
      const candidate = byId.get(result.id);
      return candidate === undefined ? [] : [compareCase(result, candidate)];
    });
    const verdict = verdictOf(verdicts);
    const count = (outcome: string): number =>
      verdicts.filter((entry) => entry.outcome === outcome).length;
    const lines = [
      ...verdicts
        .filter((entry) => entry.outcome !== 'same')
        .map(
          (entry) =>
            `${entry.outcome} ${entry.id}: ${rank(entry.rankBefore)} -> ${rank(entry.rankAfter)}`
        ),
      ...verdicts
        .filter((entry) => entry.overlap < LOW_OVERLAP)
        .map((entry) => `overlap ${entry.overlap.toFixed(2)} ${entry.id}: ${entry.query}`),
      ...verdicts
        .filter((entry) => !entry.isTotalClose)
        .map((entry) => {
          const was = before.find((result) => result.id === entry.id);
          const now = byId.get(entry.id);
          return `total ${entry.id}: poems ${was?.poemTotalCount} -> ${now?.poemTotalCount}, poets ${was?.poetTotalCount} -> ${now?.poetTotalCount}`;
        }),
      barLine('1 ranking', verdict.ranking, `${count('win')} wins, ${count('loss')} losses`),
      barLine('2 poets', verdict.poets),
      barLine('3 overlap', verdict.overlap, `mean ${verdict.meanOverlap.toFixed(3)}`),
      barLine('4 totals', verdict.totals),
      barLine(
        '5 snippets',
        verdict.snippets,
        `${(verdict.snippetShare * 100).toFixed(1)}% identical`
      ),
      ...(
        [
          ['baseline', before],
          ['candidate', after],
        ] as const
      ).map(([name, results]) => {
        const times = results.map((result) => result.milliseconds);
        return `${name}: p50 ${percentile(times, 0.5)} ms, p95 ${percentile(times, 0.95)} ms, median ${median(times)} ms`;
      }),
    ];
    yield* Console.log(lines.join('\n'));
    if (!verdict.passed) {
      return yield* new CheckFailed({ message: 'The candidate fails the bar.' });
    }
  });

const diff = Command.make(
  'search-diff',
  {
    baseline: Argument.String('baseline.json'),
    candidate: Argument.String('candidate.json'),
  },
  Effect.fn(function* ({ baseline, candidate }) {
    const before = yield* readJson(Results, baseline);
    const after = yield* readJson(Results, candidate);
    yield* report(before, after, candidate);
  })
);

runScript(Command.run(diff, { version: '1' }));
