CREATE OR REPLACE FUNCTION public.fill_poem_gaps(p_kept integer, p_merged integer)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.poems kept
  SET meter_id = CASE WHEN kept_meter.slug = 'ghayrmaruf' THEN merged.meter_id ELSE kept.meter_id END,
      theme_id = CASE WHEN kept_theme.slug = 'almutafarriqat' THEN merged.theme_id ELSE kept.theme_id END,
      collection_id = COALESCE(kept.collection_id, merged.collection_id),
      genre_id = COALESCE(kept.genre_id, merged.genre_id),
      has_disputed_attribution = kept.has_disputed_attribution OR merged.has_disputed_attribution
  FROM public.poems merged, public.meters kept_meter, public.themes kept_theme
  WHERE kept.id = p_kept
    AND merged.id = p_merged
    AND kept_meter.id = kept.meter_id
    AND kept_theme.id = kept.theme_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.merge_poem(p_kept integer, p_merged integer)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_kept_poet         integer;
  v_kept_variant_of   integer;
  v_kept_collection   integer;
  v_merged_poet       integer;
  v_merged_slug       text;
  v_merged_variant_of integer;
  v_merged_collection integer;
BEGIN
  IF p_kept = p_merged THEN
    RAISE EXCEPTION 'merge_poem: poem % cannot be merged into itself', p_kept;
  END IF;
  SELECT poet_id, variant_of_id, collection_id
    INTO v_kept_poet, v_kept_variant_of, v_kept_collection
    FROM public.poems WHERE id = p_kept;
  SELECT poet_id, slug, variant_of_id, collection_id
    INTO v_merged_poet, v_merged_slug, v_merged_variant_of, v_merged_collection
    FROM public.poems WHERE id = p_merged;
  IF v_kept_poet IS NULL OR v_merged_poet IS NULL THEN
    RAISE EXCEPTION 'merge_poem: both poems must exist (% kept, % merged)', p_kept, p_merged;
  END IF;
  IF v_kept_poet <> v_merged_poet THEN
    RAISE EXCEPTION 'merge_poem: % and % belong to different poets, which is an attribution question', p_kept, p_merged;
  END IF;
  IF v_merged_collection IS NOT NULL AND v_kept_collection IS NULL THEN
    RAISE EXCEPTION 'merge_poem: % is in a collection and must be kept, not merged into %', p_merged, p_kept;
  END IF;
  IF (v_kept_variant_of IS NOT NULL AND v_kept_variant_of <> p_merged)
     OR (v_merged_variant_of IS NOT NULL AND v_merged_variant_of <> p_kept) THEN
    RAISE EXCEPTION 'merge_poem: % and % involve a variant of a third poem; a person decides', p_kept, p_merged;
  END IF;
  PERFORM public.fill_poem_gaps(p_kept, p_merged);
  UPDATE public.poem_former_slugs SET poem_id = p_kept WHERE poem_id = p_merged;
  UPDATE public.poems
  SET variant_of_id = CASE WHEN id = p_kept THEN NULL ELSE p_kept END
  WHERE variant_of_id = p_merged;
  UPDATE public.feeling_verses fv
  SET poem_id = p_kept, position = kept.position
  FROM public.poem_verses merged
  JOIN LATERAL (
    SELECT min(k.position) AS position
    FROM public.poem_verses k
    WHERE k.poem_id = p_kept AND k.verse_id = merged.verse_id
  ) kept ON kept.position IS NOT NULL
  WHERE fv.poem_id = p_merged
    AND merged.poem_id = p_merged
    AND merged.position = fv.position
    AND merged.position = (
      SELECT min(a.position) FROM public.poem_verses a
      WHERE a.poem_id = p_merged AND a.verse_id = merged.verse_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.feeling_verses taken
      WHERE taken.poem_id = p_kept AND taken.position = kept.position AND taken.feeling_id = fv.feeling_id
    );
  DELETE FROM public.poem_translations WHERE poem_id = p_merged;
  DELETE FROM public.poems WHERE id = p_merged;
  INSERT INTO public.poem_former_slugs (slug, poem_id) VALUES (v_merged_slug, p_kept);
END;
$function$;
