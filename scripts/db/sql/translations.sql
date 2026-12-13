CREATE TABLE IF NOT EXISTS public.poet_translations (
  poet_id integer NOT NULL REFERENCES public.poets (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  nickname text,
  bio text,
  PRIMARY KEY (poet_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_poet_translations_locale ON public.poet_translations (locale, poet_id);

CREATE TABLE IF NOT EXISTS public.poem_translations (
  poem_id integer NOT NULL REFERENCES public.poems (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  title text NOT NULL CHECK (title <> ''),
  translator text,
  source text,
  PRIMARY KEY (poem_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_poem_translations_locale ON public.poem_translations (locale, poem_id);

CREATE TABLE IF NOT EXISTS public.poem_translation_verses (
  poem_id integer NOT NULL,
  locale text NOT NULL,
  position integer NOT NULL,
  content text NOT NULL CHECK (content <> ''),
  PRIMARY KEY (poem_id, locale, position),
  FOREIGN KEY (poem_id, locale) REFERENCES public.poem_translations (poem_id, locale) ON DELETE CASCADE,
  FOREIGN KEY (poem_id, position) REFERENCES public.poem_verses (poem_id, position)
    ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.era_translations (
  era_id integer NOT NULL REFERENCES public.eras (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (era_id, locale)
);

CREATE TABLE IF NOT EXISTS public.meter_translations (
  meter_id integer NOT NULL REFERENCES public.meters (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (meter_id, locale)
);

CREATE TABLE IF NOT EXISTS public.rhyme_translations (
  rhyme_id integer NOT NULL REFERENCES public.rhymes (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (rhyme_id, locale)
);

CREATE TABLE IF NOT EXISTS public.theme_translations (
  theme_id integer NOT NULL REFERENCES public.themes (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (theme_id, locale)
);

CREATE TABLE IF NOT EXISTS public.collection_translations (
  collection_id integer NOT NULL REFERENCES public.collections (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (collection_id, locale)
);

CREATE TABLE IF NOT EXISTS public.poem_type_translations (
  poem_type_id bigint NOT NULL REFERENCES public.poem_types (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (poem_type_id, locale)
);

CREATE TABLE IF NOT EXISTS public.feeling_translations (
  feeling_id integer NOT NULL REFERENCES public.feelings (id) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  name text NOT NULL CHECK (name <> ''),
  description text,
  PRIMARY KEY (feeling_id, locale)
);

CREATE TABLE IF NOT EXISTS public.word_ending_translations (
  ending text NOT NULL REFERENCES public.word_ending_slugs (ending) ON DELETE RESTRICT,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  label text,
  description text NOT NULL CHECK (description <> ''),
  PRIMARY KEY (ending, locale)
);

CREATE TABLE IF NOT EXISTS public.word_glosses (
  word text NOT NULL,
  locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar'),
  gloss text NOT NULL CHECK (gloss <> ''),
  PRIMARY KEY (word, locale)
);

CREATE TABLE IF NOT EXISTS public.translation_locales (
  locale text PRIMARY KEY CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar')
);
