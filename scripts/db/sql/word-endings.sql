CREATE TABLE IF NOT EXISTS public.words (
  word text PRIMARY KEY,
  uses integer NOT NULL CHECK (uses > 0),
  final_uses integer NOT NULL CHECK (final_uses >= 0)
);

CREATE TABLE IF NOT EXISTS public.word_ending_slugs (
  ending text PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[A-Za-z]{4}$')
);

CREATE TABLE IF NOT EXISTS public.word_endings (
  ending text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  parent text,
  words_count integer NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_word_endings_parent ON public.word_endings (parent);

CREATE TABLE IF NOT EXISTS public.word_ending_words (
  ending text NOT NULL,
  rank integer NOT NULL,
  word text NOT NULL,
  uses integer NOT NULL,
  final_uses integer NOT NULL,
  PRIMARY KEY (ending, rank)
);

CREATE OR REPLACE FUNCTION public.count_verse_words()
RETURNS TABLE (word text, uses bigint, final_uses bigint)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT verse_words.word, count(*), count(*) FILTER (WHERE verse_words.is_final)
  FROM (
    SELECT t.word,
           row_number() OVER (PARTITION BY v.id ORDER BY h.ord DESC, t.ord DESC) = 1 AS is_final
    FROM public.verses v
    CROSS JOIN LATERAL unnest(string_to_array(v.content, '*')) WITH ORDINALITY AS h (part, ord)
    CROSS JOIN LATERAL regexp_split_to_table(
      translate(
        regexp_replace(h.part, '[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', 'g'),
        U&'\06CC\06A9\0671', U&'\064A\0643\0627'
      ),
      '[^\u0621-\u063A\u0641-\u064A]+'
    ) WITH ORDINALITY AS t (word, ord)
    WHERE t.word <> ''
      AND EXISTS (
        SELECT 1 FROM public.poem_verses pv
        JOIN public.poems p ON p.id = pv.poem_id
        WHERE pv.verse_id = v.id AND NOT p.is_hidden
      )
  ) verse_words
  GROUP BY verse_words.word;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_word_endings()
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  min_ending_words constant integer := 10;
  max_ending_letters constant integer := 4;
  max_slug_attempts constant integer := 10;
  new_ending text;
  candidate text;
  attempt integer;
BEGIN
  DELETE FROM public.word_ending_words;
  DELETE FROM public.word_endings;

  INSERT INTO public.word_ending_words (ending, rank, word, uses, final_uses)
  SELECT listed.ending,
         row_number() OVER (
           PARTITION BY listed.ending
           ORDER BY listed.final_uses DESC, listed.uses DESC, listed.word
         ),
         listed.word, listed.uses, listed.final_uses
  FROM (
    SELECT right(w.word, letters) AS ending, w.word, w.uses, w.final_uses,
           count(*) OVER (PARTITION BY right(w.word, letters)) AS words_count
    FROM public.words w
    CROSS JOIN generate_series(1, max_ending_letters) AS letters
    WHERE char_length(w.word) > letters
  ) listed
  WHERE listed.words_count >= min_ending_words;

  FOR new_ending IN
    SELECT DISTINCT e.ending
    FROM public.word_ending_words e
    WHERE NOT EXISTS (SELECT 1 FROM public.word_ending_slugs s WHERE s.ending = e.ending)
    ORDER BY e.ending
  LOOP
    candidate := NULL;
    FOR attempt IN 1..max_slug_attempts LOOP
      candidate := public.random_poem_slug();
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.word_ending_slugs s WHERE s.slug = candidate);
      candidate := NULL;
    END LOOP;
    IF candidate IS NULL THEN
      RAISE EXCEPTION 'refresh_word_endings: could not find a free slug after % attempts', max_slug_attempts;
    END IF;
    INSERT INTO public.word_ending_slugs (ending, slug) VALUES (new_ending, candidate);
  END LOOP;

  INSERT INTO public.word_endings (ending, slug, parent, words_count)
  SELECT e.ending, s.slug,
         CASE WHEN char_length(e.ending) > 1 THEN right(e.ending, char_length(e.ending) - 1) END,
         max(e.rank)
  FROM public.word_ending_words e
  JOIN public.word_ending_slugs s ON s.ending = e.ending
  GROUP BY e.ending, s.slug;

  ANALYZE public.word_endings;
  ANALYZE public.word_ending_words;
END;
$function$;
