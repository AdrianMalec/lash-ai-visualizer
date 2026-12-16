-- Wizualizacje AI zapisane na profilu klientki na 7 dni.
-- Pliki leżą w prywatnym buckecie `client-visualizations` w folderze <user_id>/.
-- Po upływie expires_at wiersz i plik przestają być widoczne (RLS), a funkcja lash-tryon
-- usuwa przy kolejnych generowaniach wygasłe wiersze i pliki.
CREATE TABLE public.client_visualizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  image_path text NOT NULL UNIQUE,
  style text NOT NULL DEFAULT '' CHECK (char_length(style) <= 100),
  style_name text NOT NULL DEFAULT '' CHECK (char_length(style_name) <= 200),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);
CREATE INDEX client_visualizations_user_idx ON public.client_visualizations (user_id, created_at DESC);
CREATE INDEX client_visualizations_expires_idx ON public.client_visualizations (expires_at);
GRANT SELECT, INSERT, DELETE ON public.client_visualizations TO authenticated;
GRANT ALL ON public.client_visualizations TO service_role;
ALTER TABLE public.client_visualizations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Czas życia ustala baza, a nie przeglądarka: zawsze 7 dni od zapisu.
CREATE OR REPLACE FUNCTION public.set_visualization_expiry()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.created_at := now();
  NEW.expires_at := now() + interval '7 days';
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER client_visualizations_expiry BEFORE INSERT ON public.client_visualizations
FOR EACH ROW EXECUTE FUNCTION public.set_visualization_expiry();
--> statement-breakpoint
CREATE POLICY "Clients read own active visualizations" ON public.client_visualizations
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()) AND expires_at > now());
CREATE POLICY "Clients save own visualizations" ON public.client_visualizations
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND split_part(image_path, '/', 1) = (select auth.uid())::text);
CREATE POLICY "Clients delete own visualizations" ON public.client_visualizations
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
--> statement-breakpoint
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('client-visualizations', 'client-visualizations', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE POLICY "Clients upload own visualizations" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'client-visualizations' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Clients read own active visualization files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'client-visualizations' AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (SELECT 1 FROM public.client_visualizations v
      WHERE v.image_path = storage.objects.name AND v.user_id = (select auth.uid()) AND v.expires_at > now()));
CREATE POLICY "Clients delete own visualization files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'client-visualizations' AND (storage.foldername(name))[1] = (select auth.uid())::text);
