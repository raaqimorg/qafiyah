export type Verse = { readonly n: number; readonly sadr: string; readonly ajuz: string };
export type Variant = { readonly primarySlug: string; readonly verses: readonly Verse[] };

export const MUALLAQAT_PRIMARIES: Readonly<Record<string, string>> = {
  'imru-al-qais': 'rHUD',
  tarafa: 'xjIC',
  zuhayr: 'gnNg',
  antara: 'iaqM',
  'amr-ibn-kulthum': 'YksA',
  'al-harith': 'xxWN',
  labid: 'DTyF',
};

const TAG = '$qafiyah$';
const SLUG = /^[A-Za-z]{4}$/;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const COPIED = [
  'poet_id',
  'meter_id',
  'theme_id',
  'rhyme_id',
  'era_id',
  'collection_id',
  'poem_type_id',
  'genre_id',
  'title',
  'verse_count',
  'has_disputed_attribution',
  'is_hidden',
  'has_diacritics',
].join(', ');

function quote(text: string): string {
  if (text.includes(TAG)) throw new Error(`refusing a row containing the quote tag ${TAG}`);
  return `${TAG}${text}${TAG}`;
}

function half(text: string, n: number): string {
  const trimmed = text.trim();
  if (trimmed === '') throw new Error(`verse ${n} has an empty half-line`);
  if (trimmed.includes('*')) throw new Error(`verse ${n} has a star inside a half-line`);
  return trimmed;
}

export function verseRows(verses: readonly Verse[]): string[] {
  return verses.map((verse, index) => {
    if (verse.n !== index + 1) throw new Error(`expected verse ${index + 1}, found ${verse.n}`);
    return `${half(verse.sadr, verse.n)}*${half(verse.ajuz, verse.n)}`;
  });
}

function promoteOne(variant: Variant, variantSource: string): string {
  if (!SLUG.test(variant.primarySlug)) throw new Error(`refusing the slug ${variant.primarySlug}`);
  const rows = verseRows(variant.verses);
  const inserts = rows.flatMap((row, index) => {
    const text = quote(row);
    return [
      `  INSERT INTO public.verses (content, content_hash) VALUES (${text}, md5(${text})) ON CONFLICT (content_hash) DO NOTHING;`,
      `  INSERT INTO public.poem_verses (poem_id, verse_id, position) SELECT primary_id, id, ${index + 1} FROM public.verses WHERE content_hash = md5(${text});`,
    ];
  });
  return [
    'DO $promote$',
    'DECLARE',
    '  primary_id integer;',
    '  new_id integer;',
    '  new_slug text;',
    '  old_count integer;',
    'BEGIN',
    `  SELECT id, verse_count INTO primary_id, old_count FROM public.poems WHERE slug = '${variant.primarySlug}' AND variant_of_id IS NULL;`,
    `  IF primary_id IS NULL THEN RAISE EXCEPTION 'no primary with the slug ${variant.primarySlug}'; END IF;`,
    `  IF EXISTS (SELECT 1 FROM public.poems WHERE id = primary_id AND variant_source IS NOT NULL) THEN RAISE EXCEPTION '${variant.primarySlug} has a variant source already'; END IF;`,
    '  LOOP',
    `    new_slug := (SELECT string_agg(substr('${LETTERS}', 1 + floor(random() * 52)::integer, 1), '') FROM generate_series(1, 4));`,
    '    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.poems WHERE slug = new_slug)',
    '      AND NOT EXISTS (SELECT 1 FROM public.poem_former_slugs WHERE slug = new_slug);',
    '  END LOOP;',
    `  INSERT INTO public.poems (${COPIED}, slug, variant_of_id)`,
    `  SELECT ${COPIED}, new_slug, primary_id FROM public.poems WHERE id = primary_id`,
    '  RETURNING id INTO new_id;',
    '  UPDATE public.poem_verses SET poem_id = new_id WHERE poem_id = primary_id;',
    ...inserts,
    `  UPDATE public.poems SET verse_count = ${rows.length}, variant_source = ${quote(variantSource)} WHERE id = primary_id;`,
    `  IF (SELECT count(*) FROM public.poem_verses WHERE poem_id = new_id) <> old_count THEN RAISE EXCEPTION '${variant.primarySlug}: old_count <> moved rows'; END IF;`,
    `  IF (SELECT count(*) FROM public.poem_verses WHERE poem_id = primary_id) <> ${rows.length} THEN RAISE EXCEPTION '${variant.primarySlug}: new rows missing'; END IF;`,
    `  RAISE NOTICE '${variant.primarySlug}: % old rows moved to %, ${rows.length} new rows', old_count, new_slug;`,
    'END $promote$;',
  ].join('\n');
}

export function promotionSql(variants: readonly Variant[], variantSource: string): string {
  return `${['BEGIN;', ...variants.map((variant) => promoteOne(variant, variantSource)), 'COMMIT;'].join('\n')}\n`;
}
