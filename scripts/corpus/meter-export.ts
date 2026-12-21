export const METER_MODES = ['classical', 'free-verse', 'nabati', 'muwashshah'] as const;

export type MeterMode = (typeof METER_MODES)[number];

const POEMS_OF: Record<MeterMode, string> = {
  classical: "t.slug = 'amudi'",
  'free-verse': "t.slug = 'hurr'",
  nabati: "t.slug = 'nabati'",
  muwashshah: "m.slug = 'almuwashshah'",
};

export const EVAL_FLAGS: Record<MeterMode, readonly string[]> = {
  classical: [],
  'free-verse': ['--free-verse'],
  nabati: ['--nabati'],
  muwashshah: ['--muwashshah'],
};

export const learnsClassicalWords = (mode: MeterMode): boolean =>
  mode === 'free-verse' || mode === 'muwashshah';

export const poemsSql = (mode: MeterMode): string =>
  [
    "SELECT json_build_object('slug', p.slug, 'meter', m.slug, 'poet', po.slug, 'era', e.slug, 'has_diacritics', p.has_diacritics,",
    "  'verses', (SELECT json_agg(to_json(string_to_array(v.content, '*')) ORDER BY pv.position)",
    '    FROM public.poem_verses pv JOIN public.verses v ON v.id = pv.verse_id WHERE pv.poem_id = p.id))',
    'FROM public.poems p',
    'JOIN public.poem_types t ON t.id = p.poem_type_id',
    'JOIN public.meters m ON m.id = p.meter_id',
    'JOIN public.poets po ON po.id = p.poet_id',
    'LEFT JOIN public.eras e ON e.id = po.era_id',
    `WHERE ${POEMS_OF[mode]} AND NOT p.is_hidden AND p.variant_of_id IS NULL`,
    'ORDER BY p.slug;',
  ].join('\n');
