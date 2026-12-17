CREATE OR REPLACE FUNCTION public.refresh_poem_diacritics()
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
SET max_parallel_workers_per_gather TO 0
AS $function$
BEGIN
  UPDATE public.poems p
  SET has_diacritics = r.has_diacritics
  FROM (
    SELECT pv.poem_id,
           sum(length(v.content) - length(regexp_replace(v.content, '[ً-ْ]', '', 'g')))
             >= 0.3 * sum(length(regexp_replace(v.content, '[^ء-ي]', '', 'g')))
           AND sum(length(regexp_replace(v.content, '[^ء-ي]', '', 'g'))) > 0 AS has_diacritics
    FROM public.poem_verses pv
    JOIN public.verses v ON v.id = pv.verse_id
    GROUP BY pv.poem_id
  ) r
  WHERE r.poem_id = p.id
    AND p.has_diacritics IS DISTINCT FROM r.has_diacritics;
END;
$function$;
