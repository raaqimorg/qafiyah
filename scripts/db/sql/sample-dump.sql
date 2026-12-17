BEGIN;

CREATE TEMP TABLE sampled_poem_ids AS
SELECT p.id
FROM poems p
JOIN poets pt ON pt.id = p.poet_id
WHERE pt.slug = ANY (string_to_array(:'fixture_poets', ','));

INSERT INTO sampled_poem_ids
SELECT ranked.id
FROM (
  SELECT first_poem.id, row_number() OVER (ORDER BY first_poem.poet_id) AS position
  FROM (
    SELECT DISTINCT ON (p.poet_id) p.poet_id, p.id
    FROM poems p
    JOIN eras e ON e.id = p.era_id
    JOIN poets pt ON pt.id = p.poet_id
    WHERE e.slug = 'jahili'
      AND NOT pt.slug = ANY (string_to_array(:'fixture_poets', ','))
    ORDER BY p.poet_id, p.id
  ) first_poem
) ranked
WHERE ranked.position <= :poem_count - (SELECT count(*) FROM sampled_poem_ids);

UPDATE poems SET variant_of_id = NULL
WHERE variant_of_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM sampled_poem_ids s WHERE s.id = poems.variant_of_id);

DELETE FROM poem_former_slugs a WHERE NOT EXISTS (
  SELECT 1 FROM sampled_poem_ids s WHERE s.id = a.poem_id
);

DELETE FROM poem_translation_verses t WHERE NOT EXISTS (
  SELECT 1 FROM sampled_poem_ids s WHERE s.id = t.poem_id
);

DELETE FROM poem_translations t WHERE NOT EXISTS (
  SELECT 1 FROM sampled_poem_ids s WHERE s.id = t.poem_id
);

DELETE FROM poems p WHERE NOT EXISTS (
  SELECT 1 FROM sampled_poem_ids s WHERE s.id = p.id
);

DELETE FROM verses v WHERE NOT EXISTS (
  SELECT 1 FROM poem_verses pv WHERE pv.verse_id = v.id
);

DELETE FROM poet_former_slugs a WHERE NOT EXISTS (
  SELECT 1 FROM poems p WHERE p.poet_id = a.poet_id
);

DELETE FROM poet_translations t WHERE NOT EXISTS (
  SELECT 1 FROM poems p WHERE p.poet_id = t.poet_id
);

DELETE FROM poets pt WHERE NOT EXISTS (
  SELECT 1 FROM poems p WHERE p.poet_id = pt.id
);

CREATE TEMP TABLE sample_word_tails AS
SELECT DISTINCT right(t.word, char_length(t.word) - dropped) AS word
FROM public.count_verse_words() t
CROSS JOIN generate_series(0, 4) AS dropped
WHERE char_length(t.word) - dropped >= 2;

DELETE FROM public.words w
WHERE NOT EXISTS (SELECT 1 FROM sample_word_tails s WHERE s.word = w.word);

DELETE FROM public.word_meanings m
WHERE NOT EXISTS (SELECT 1 FROM public.words w WHERE w.word = m.word);

SELECT public.refresh_word_endings();

DELETE FROM public.word_ending_translations t
WHERE NOT EXISTS (SELECT 1 FROM public.word_endings e WHERE e.ending = t.ending);

DELETE FROM public.word_ending_slugs s
WHERE NOT EXISTS (SELECT 1 FROM public.word_endings e WHERE e.ending = s.ending);

COMMIT;
