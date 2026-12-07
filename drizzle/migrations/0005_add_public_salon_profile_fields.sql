ALTER TABLE public.salons
  ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN address text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.salons.description IS 'Public salon description shown on the salon profile.';
COMMENT ON COLUMN public.salons.address IS 'Public salon address shown on the salon profile and map.';