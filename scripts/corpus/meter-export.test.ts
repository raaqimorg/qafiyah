import { expect, test } from 'bun:test';

import { EVAL_FLAGS, learnsClassicalWords, poemsSql } from './meter-export';

test('exports the visible primary poems of one poem type', () => {
  const sql = poemsSql('nabati');
  expect(sql).toContain("WHERE t.slug = 'nabati' AND NOT p.is_hidden AND p.variant_of_id IS NULL");
  expect(sql).toContain("string_to_array(v.content, '*')");
});

test('exports the muwashshah poems by meter, whatever their type', () =>
  expect(poemsSql('muwashshah')).toContain("WHERE m.slug = 'almuwashshah'"));

test('gives each mode its prosody-eval flag', () => {
  expect(EVAL_FLAGS.classical).toEqual([]);
  expect(EVAL_FLAGS.nabati).toEqual(['--nabati']);
});

test('learns the classical word table for free verse and muwashshah only', () => {
  expect(learnsClassicalWords('free-verse')).toBe(true);
  expect(learnsClassicalWords('muwashshah')).toBe(true);
  expect(learnsClassicalWords('nabati')).toBe(false);
});

test('exports the poet and the era of each poem', () => {
  const sql = poemsSql('classical');
  expect(sql).toContain("'poet', po.slug");
  expect(sql).toContain("'era', e.slug");
});
