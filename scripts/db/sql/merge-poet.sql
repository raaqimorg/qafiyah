CREATE OR REPLACE FUNCTION public.reattribute_poem(p_poem integer, p_poet integer)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_variant_of integer;
  v_era        integer;
  v_hidden     boolean;
BEGIN
  SELECT variant_of_id INTO v_variant_of FROM public.poems WHERE id = p_poem;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reattribute_poem: poem % does not exist', p_poem;
  END IF;
  IF v_variant_of IS NOT NULL THEN
    RAISE EXCEPTION 'reattribute_poem: % is a variant of %; move its primary', p_poem, v_variant_of;
  END IF;
  SELECT era_id, is_hidden INTO v_era, v_hidden FROM public.poets WHERE id = p_poet;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reattribute_poem: poet % does not exist', p_poet;
  END IF;
  UPDATE public.poems SET poet_id = p_poet, era_id = v_era, is_hidden = v_hidden
  WHERE id = p_poem OR variant_of_id = p_poem;
END;
$function$;

CREATE OR REPLACE FUNCTION public.merge_poet(p_kept integer, p_merged integer)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  kept      public.poets%ROWTYPE;
  merged    public.poets%ROWTYPE;
  v_unknown integer;
BEGIN
  IF p_kept = p_merged THEN
    RAISE EXCEPTION 'merge_poet: poet % cannot be merged into itself', p_kept;
  END IF;
  SELECT * INTO kept FROM public.poets WHERE id = p_kept;
  SELECT * INTO merged FROM public.poets WHERE id = p_merged;
  IF kept.id IS NULL OR merged.id IS NULL THEN
    RAISE EXCEPTION 'merge_poet: both poets must exist (% kept, % merged)', p_kept, p_merged;
  END IF;
  IF kept.is_anonymous OR merged.is_anonymous THEN
    RAISE EXCEPTION 'merge_poet: % or % is an anonymous poet; move poems with reattribute_poem instead', p_kept, p_merged;
  END IF;
  IF merged.has_avatar AND NOT kept.has_avatar THEN
    RAISE EXCEPTION 'merge_poet: % holds the avatar, so it must be kept', p_merged;
  END IF;
  IF kept.is_hidden <> merged.is_hidden THEN
    RAISE EXCEPTION 'merge_poet: one of % and % is hidden; a person decides', p_kept, p_merged;
  END IF;
  SELECT id INTO v_unknown FROM public.eras WHERE slug = 'ghayrmaruf';
  IF kept.era_id <> merged.era_id AND kept.era_id <> v_unknown AND merged.era_id <> v_unknown THEN
    RAISE EXCEPTION 'merge_poet: % and % have different known eras; a person decides', p_kept, p_merged;
  END IF;
  UPDATE public.poets
  SET era_id = CASE WHEN kept.era_id = v_unknown THEN merged.era_id ELSE kept.era_id END,
      nickname = COALESCE(kept.nickname, merged.nickname),
      biography = COALESCE(kept.biography, merged.biography),
      birth_ce = COALESCE(kept.birth_ce, merged.birth_ce),
      death_ce = COALESCE(kept.death_ce, merged.death_ce),
      birth_ah = COALESCE(kept.birth_ah, merged.birth_ah),
      death_ah = COALESCE(kept.death_ah, merged.death_ah),
      gender_id = COALESCE(kept.gender_id, merged.gender_id),
      nation_id = COALESCE(kept.nation_id, merged.nation_id),
      has_disputed_attribution = kept.has_disputed_attribution OR merged.has_disputed_attribution
  WHERE id = p_kept;
  UPDATE public.poems
  SET poet_id = p_kept, era_id = (SELECT era_id FROM public.poets WHERE id = p_kept)
  WHERE poet_id = p_merged;
  UPDATE public.poet_former_slugs SET poet_id = p_kept WHERE poet_id = p_merged;
  DELETE FROM public.poet_translations WHERE poet_id = p_merged;
  DELETE FROM public.poets WHERE id = p_merged;
  INSERT INTO public.poet_former_slugs (slug, poet_id) VALUES (merged.slug, p_kept);
END;
$function$;
