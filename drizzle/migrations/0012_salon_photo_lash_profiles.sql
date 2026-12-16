-- Cache profili rzęs (cech opisanych przez Gemini) dla zdjęć portfolio salonów.
-- Funkcja match-salons opisuje każde zdjęcie raz; wpis jest aktualny, dopóki zgadza się adres
-- zdjęcia i model. Tabela jest dostępna tylko dla funkcji serwerowych (service_role).
CREATE TABLE public.salon_photo_lash_profiles (
  photo_id uuid PRIMARY KEY REFERENCES public.salon_photos(id) ON DELETE CASCADE,
  url text NOT NULL,
  model text NOT NULL,
  profile jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.salon_photo_lash_profiles TO service_role;
ALTER TABLE public.salon_photo_lash_profiles ENABLE ROW LEVEL SECURITY;
