CREATE OR REPLACE FUNCTION public.refresh_related_poems()
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
SET work_mem TO '64MB'
AS $function$
BEGIN
  CREATE TEMP TABLE tmp_base ON COMMIT DROP AS
  SELECT p.id, p.poet_id, p.era_id, p.theme_id, p.meter_id, p.rhyme_id, p.poem_type_id, p.variant_of_id
  FROM public.poems p
  WHERE NOT p.is_hidden;
  CREATE INDEX ON tmp_base (id);

  CREATE TEMP TABLE tmp_pool ON COMMIT DROP AS
  SELECT b.id, b.poet_id, b.era_id, b.theme_id, b.meter_id, b.rhyme_id
  FROM tmp_base b
  JOIN public.poets      pt ON pt.id = b.poet_id
  JOIN public.eras       e  ON e.id  = b.era_id
  JOIN public.meters     m  ON m.id  = b.meter_id
  JOIN public.poem_types ty ON ty.id = b.poem_type_id
  WHERE NOT pt.is_anonymous
    AND e.slug IN ('jahili', 'islami', 'umawi', 'abbasi', 'andalusi', 'fatimi', 'ayyubi', 'mamluki')
    AND m.slug <> 'ghayrmaruf'
    AND ty.slug = 'amudi'
    AND b.variant_of_id IS NULL;
  CREATE INDEX ON tmp_pool (id);

  CREATE TEMP TABLE tmp_wide ON COMMIT DROP AS
  SELECT b.id, b.poet_id, b.era_id
  FROM tmp_base b
  JOIN public.poets pt ON pt.id = b.poet_id
  WHERE NOT pt.is_anonymous
    AND b.variant_of_id IS NULL;

  CREATE TEMP TABLE tmp_ranked ON COMMIT DROP AS
  SELECT 'poet'::text AS category, poet_id AS partition_key, id,
         (row_number() OVER (PARTITION BY poet_id  ORDER BY hashtextextended(id::text, 11)))::int AS row_rank
  FROM tmp_pool
  UNION ALL
  SELECT 'era', era_id, id,
         (row_number() OVER (PARTITION BY era_id   ORDER BY hashtextextended(id::text, 12)))::int
  FROM tmp_pool
  UNION ALL
  SELECT 'theme', theme_id, id,
         (row_number() OVER (PARTITION BY theme_id ORDER BY hashtextextended(id::text, 13)))::int
  FROM tmp_pool
  UNION ALL
  SELECT 'meter', meter_id, id,
         (row_number() OVER (PARTITION BY meter_id ORDER BY hashtextextended(id::text, 14)))::int
  FROM tmp_pool
  UNION ALL
  SELECT 'rhyme', rhyme_id, id,
         (row_number() OVER (PARTITION BY rhyme_id ORDER BY hashtextextended(id::text, 15)))::int
  FROM tmp_pool
  UNION ALL
  SELECT 'own_poet', poet_id, id,
         (row_number() OVER (PARTITION BY poet_id  ORDER BY hashtextextended(id::text, 16)))::int
  FROM tmp_wide
  UNION ALL
  SELECT 'own_era', w.era_id, w.id,
         (row_number() OVER (PARTITION BY w.era_id ORDER BY hashtextextended(w.id::text, 17)))::int
  FROM tmp_wide w
  JOIN public.eras e ON e.id = w.era_id
  WHERE e.slug <> 'ghayrmaruf'
  UNION ALL
  SELECT 'fill', 0, id,
         (row_number() OVER (ORDER BY hashtextextended(id::text, 18)))::int
  FROM tmp_pool;
  CREATE INDEX ON tmp_ranked (category, partition_key, row_rank);

  CREATE TEMP TABLE tmp_sizes ON COMMIT DROP AS
  SELECT category, partition_key, count(*)::int AS size
  FROM tmp_ranked
  GROUP BY category, partition_key;
  CREATE INDEX ON tmp_sizes (category, partition_key);

  ANALYZE tmp_base;
  ANALYZE tmp_pool;
  ANALYZE tmp_ranked;
  ANALYZE tmp_sizes;

  CREATE TEMP TABLE tmp_related_poems ON COMMIT DROP AS
  WITH
  targets AS (
    SELECT
      b.id AS poem_id,
      b.variant_of_id AS own_primary,
      x.category,
      x.partition_key,
      g.offset_index,
      (((hashtextextended(b.id::text || x.category, 7) & 9223372036854775807) + g.offset_index) % s.size) + 1 AS target_rank
    FROM tmp_base b
    CROSS JOIN LATERAL (VALUES
      ('poet'::text,  b.poet_id,   4),
      ('era',         b.era_id,    16),
      ('theme',       b.theme_id,  4),
      ('meter',       b.meter_id,  4),
      ('rhyme',       b.rhyme_id,  4),
      ('own_poet',    b.poet_id,   4),
      ('own_era',     b.era_id,    16),
      ('fill',        0,           10)
    ) AS x(category, partition_key, per_group_limit)
    LEFT JOIN tmp_pool pl ON pl.id = b.id
    JOIN tmp_sizes s ON s.category = x.category AND s.partition_key = x.partition_key
    CROSS JOIN LATERAL generate_series(0, x.per_group_limit - 1) AS g(offset_index)
    WHERE x.category NOT IN ('own_poet', 'own_era') OR pl.id IS NULL
  ),

  matches AS (
    SELECT t.poem_id, r.id AS related_poem_id, t.category, min(t.offset_index) AS offset_index
    FROM targets t
    JOIN tmp_ranked r ON r.category = t.category AND r.partition_key = t.partition_key AND r.row_rank = t.target_rank
    WHERE r.id <> t.poem_id AND r.id IS DISTINCT FROM t.own_primary
    GROUP BY t.poem_id, r.id, t.category
  ),

  best_category AS (
    SELECT DISTINCT ON (poem_id, related_poem_id)
      poem_id, related_poem_id, category, offset_index,
      CASE category WHEN 'poet' THEN 1 WHEN 'own_poet' THEN 1 WHEN 'era' THEN 2 WHEN 'own_era' THEN 2 WHEN 'theme' THEN 3
                    WHEN 'meter' THEN 4 WHEN 'rhyme' THEN 5 ELSE 7 END AS priority
    FROM matches
    ORDER BY poem_id, related_poem_id,
             CASE category WHEN 'poet' THEN 1 WHEN 'own_poet' THEN 1 WHEN 'era' THEN 2 WHEN 'own_era' THEN 2 WHEN 'theme' THEN 3
                           WHEN 'meter' THEN 4 WHEN 'rhyme' THEN 5 ELSE 7 END,
             offset_index
  ),

  capped AS (
    SELECT *,
      row_number() OVER (PARTITION BY poem_id, category ORDER BY offset_index) AS category_rank
    FROM best_category
  ),

  shortlist AS (
    SELECT poem_id, related_poem_id,
      CASE WHEN category IN ('era', 'own_era') AND category_rank > 2 THEN 6 ELSE priority END AS group_rank,
      category_rank AS category_order
    FROM capped
    WHERE category IN ('era', 'own_era', 'fill') OR category_rank <= 2
  ),

  ranked_final AS (
    SELECT poem_id, related_poem_id, group_rank,
      row_number() OVER (PARTITION BY poem_id ORDER BY group_rank, category_order, related_poem_id)::smallint AS rank
    FROM shortlist
  )

  SELECT poem_id, related_poem_id, greatest(6 - group_rank, 0)::smallint AS score, rank
  FROM ranked_final
  WHERE rank <= 10;

  ALTER TABLE public.related_poems
    DROP CONSTRAINT related_poems_poem_id_fkey,
    DROP CONSTRAINT related_poems_related_poem_id_fkey;

  TRUNCATE public.related_poems;

  INSERT INTO public.related_poems (poem_id, related_poem_id, score, rank)
  SELECT poem_id, related_poem_id, score, rank
  FROM tmp_related_poems;

  ALTER TABLE public.related_poems
    ADD CONSTRAINT related_poems_poem_id_fkey
      FOREIGN KEY (poem_id) REFERENCES public.poems (id) ON DELETE CASCADE,
    ADD CONSTRAINT related_poems_related_poem_id_fkey
      FOREIGN KEY (related_poem_id) REFERENCES public.poems (id) ON DELETE CASCADE;
END;
$function$;
