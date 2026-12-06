CREATE TABLE IF NOT EXISTS public.poem_popularity (
  poem_id integer PRIMARY KEY REFERENCES public.poems (id) ON DELETE CASCADE,
  viewers integer NOT NULL CHECK (viewers > 0)
);
