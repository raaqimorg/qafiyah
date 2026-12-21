import { Result } from 'effect';

const NOT_A_LABEL = "('ghayrmaruf', 'almuwashshah', 'shirtafila')";
const MIN_SHARED_LETTERS = 20;

export const DERIVED_METERS_SQL = [
  'WITH variant AS (',
  "  SELECT v.slug, mp.slug AS meter, 'variant' AS source, p.slug AS evidence",
  '  FROM public.poems v',
  '  JOIN public.poems p ON p.id = v.variant_of_id',
  '  JOIN public.meters mv ON mv.id = v.meter_id',
  '  JOIN public.meters mp ON mp.id = p.meter_id',
  `  WHERE mv.slug = 'ghayrmaruf' AND mp.slug NOT IN ${NOT_A_LABEL} AND NOT p.is_hidden`,
  '),',
  'part_text AS (',
  '  SELECT p.id AS poem_id, p.slug, m.slug AS meter,',
  "    regexp_replace(v.content, '[\\u064B-\\u0652\\u0670\\u0640[:space:][:punct:]*«»،؛]', '', 'g') AS letters",
  '  FROM public.poem_verses pv',
  '  JOIN public.verses v ON v.id = pv.verse_id',
  '  JOIN public.poems p ON p.id = pv.poem_id',
  '  JOIN public.meters m ON m.id = p.meter_id',
  '  WHERE NOT p.is_hidden AND p.variant_of_id IS NULL',
  '),',
  'shared AS (',
  "  SELECT u.slug, min(k.meter) AS meter, 'shared verse' AS source, min(k.slug) AS evidence",
  '  FROM part_text u',
  '  JOIN part_text k ON k.letters = u.letters AND k.poem_id <> u.poem_id',
  `  WHERE u.meter = 'ghayrmaruf' AND k.meter NOT IN ${NOT_A_LABEL}`,
  `    AND length(u.letters) >= ${MIN_SHARED_LETTERS}`,
  '  GROUP BY u.slug',
  '  HAVING count(DISTINCT k.meter) = 1',
  ')',
  'SELECT slug, meter, source, evidence FROM variant',
  'UNION ALL',
  'SELECT slug, meter, source, evidence FROM shared',
  'ORDER BY 1;',
].join('\n');

export type DerivedMeter = {
  readonly slug: string;
  readonly meter: string;
  readonly source: string;
  readonly evidence: string;
};

const parseDerivedMeter = (line: string): Result.Result<DerivedMeter, string> => {
  const [slug, meter, source, evidence, ...rest] = line.split('\t');
  if (
    slug === undefined ||
    meter === undefined ||
    source === undefined ||
    evidence === undefined ||
    rest.length > 0
  )
    return Result.fail(`a derived meter row needs four columns: ${line}`);
  return Result.succeed({ slug, meter, source, evidence });
};

export const parseDerivedMeters = (tsv: string): Result.Result<DerivedMeter[], string> =>
  Result.all(
    tsv
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => parseDerivedMeter(line))
  );
