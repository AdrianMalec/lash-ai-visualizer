ALTER TABLE public.appointments
  ADD COLUMN client_email text NOT NULL DEFAULT '',
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN refill_reminder_sent_at timestamptz;

ALTER TABLE public.salon_photos
  ADD COLUMN photo_kind text NOT NULL DEFAULT 'portfolio',
  ADD COLUMN client_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN pair_id uuid,
  ADD COLUMN appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL;
ALTER TABLE public.salon_photos
  ADD CONSTRAINT salon_photos_kind_check CHECK (photo_kind IN ('portfolio','before','after')),
  ADD CONSTRAINT salon_photos_consent_check CHECK (photo_kind = 'portfolio' OR client_consent);
CREATE INDEX salon_photos_pair_idx ON public.salon_photos (pair_id);

DROP POLICY "Photos public read" ON public.salon_photos;
DROP POLICY "Owners manage photos" ON public.salon_photos;
CREATE POLICY "Photos public read" ON public.salon_photos FOR SELECT TO anon
  USING (photo_kind = 'portfolio' OR client_consent);
CREATE POLICY "Owners read photos" ON public.salon_photos FOR SELECT TO authenticated
  USING (photo_kind = 'portfolio' OR client_consent OR owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE POLICY "Owners insert photos" ON public.salon_photos FOR INSERT TO authenticated
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE POLICY "Owners update photos" ON public.salon_photos FOR UPDATE TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'))
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE POLICY "Owners delete photos" ON public.salon_photos FOR DELETE TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));

CREATE TABLE public.salon_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  client_id uuid,
  client_name text NOT NULL,
  client_phone text NOT NULL,
  client_email text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, client_phone)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salon_clients TO authenticated;
GRANT ALL ON public.salon_clients TO service_role;
ALTER TABLE public.salon_clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage client cards" ON public.salon_clients FOR ALL TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'))
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE INDEX salon_clients_salon_name_idx ON public.salon_clients (salon_id, client_name);
CREATE INDEX salon_clients_client_idx ON public.salon_clients (client_id);

CREATE TABLE public.lash_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  salon_client_id uuid NOT NULL REFERENCES public.salon_clients(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  inner_mm integer NOT NULL,
  center_mm integer NOT NULL,
  outer_mm integer NOT NULL,
  curl text NOT NULL DEFAULT '',
  thickness text NOT NULL DEFAULT '',
  density text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (inner_mm BETWEEN 4 AND 20 AND center_mm BETWEEN 4 AND 20 AND outer_mm BETWEEN 4 AND 20)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lash_mappings TO authenticated;
GRANT ALL ON public.lash_mappings TO service_role;
ALTER TABLE public.lash_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage lash mappings" ON public.lash_mappings FOR ALL TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'))
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE INDEX lash_mappings_client_created_idx ON public.lash_mappings (salon_client_id, created_at desc);
CREATE INDEX lash_mappings_salon_idx ON public.lash_mappings (salon_id);

CREATE TABLE public.health_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  salon_client_id uuid NOT NULL REFERENCES public.salon_clients(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_data text NOT NULL,
  photo_consent boolean NOT NULL DEFAULT false,
  consent_version text NOT NULL DEFAULT '1',
  signed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.health_consents TO authenticated;
GRANT ALL ON public.health_consents TO service_role;
ALTER TABLE public.health_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage health consents" ON public.health_consents FOR ALL TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'))
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));
CREATE INDEX health_consents_client_signed_idx ON public.health_consents (salon_client_id, signed_at desc);
CREATE INDEX health_consents_salon_idx ON public.health_consents (salon_id);

CREATE TABLE public.salon_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL UNIQUE REFERENCES public.appointments(id) ON DELETE CASCADE,
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.salon_reviews TO anon, authenticated;
GRANT ALL ON public.salon_reviews TO service_role;
ALTER TABLE public.salon_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Reviews public read" ON public.salon_reviews FOR SELECT TO anon, authenticated USING (true);
CREATE INDEX salon_reviews_salon_created_idx ON public.salon_reviews (salon_id, created_at desc);
CREATE INDEX salon_reviews_client_idx ON public.salon_reviews (client_id);

CREATE TABLE public.calendar_connections (
  salon_id uuid PRIMARY KEY REFERENCES public.salons(id) ON DELETE CASCADE,
  feed_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  import_url text NOT NULL DEFAULT '',
  last_synced_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_connections TO authenticated;
GRANT ALL ON public.calendar_connections TO service_role;
ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage calendar connections" ON public.calendar_connections FOR ALL TO authenticated
  USING (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'))
  WITH CHECK (owns_salon(salon_id) OR has_role((select auth.uid()), 'admin'));

CREATE TABLE public.external_busy_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salon_id uuid NOT NULL REFERENCES public.salons(id) ON DELETE CASCADE,
  external_uid text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (salon_id, external_uid),
  CHECK (ends_at > starts_at)
);
GRANT ALL ON public.external_busy_blocks TO service_role;
ALTER TABLE public.external_busy_blocks ENABLE ROW LEVEL SECURITY;
CREATE INDEX external_busy_blocks_salon_time_idx ON public.external_busy_blocks (salon_id, starts_at, ends_at);

CREATE OR REPLACE FUNCTION public.submit_review(p_appointment uuid, p_rating integer, p_comment text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.appointments; result_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Zaloguj się, aby dodać opinię'; END IF;
  IF p_rating NOT BETWEEN 1 AND 5 OR length(p_comment) > 1000 THEN RAISE EXCEPTION 'Ocena musi mieć 1–5 gwiazdek, a komentarz maksymalnie 1000 znaków'; END IF;
  SELECT * INTO a FROM public.appointments WHERE id=p_appointment AND client_id=auth.uid() AND status='completed';
  IF NOT FOUND THEN RAISE EXCEPTION 'Opinię można dodać tylko po zrealizowanej wizycie'; END IF;
  INSERT INTO public.salon_reviews(appointment_id,salon_id,client_id,rating,comment,updated_at)
  VALUES(a.id,a.salon_id,auth.uid(),p_rating,trim(p_comment),now())
  ON CONFLICT (appointment_id) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,updated_at=now()
  RETURNING id INTO result_id;
  RETURN result_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_review(uuid,integer,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_review(uuid,integer,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.booking_slots(p_salon uuid, p_service uuid, p_employee uuid, p_day date, p_exclude uuid DEFAULT NULL::uuid)
RETURNS TABLE(starts_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT slot FROM public.salon_booking_hours h
 JOIN public.salon_services svc ON svc.salon_id=h.salon_id AND svc.id=p_service
 JOIN public.salon_employees e ON e.salon_id=h.salon_id AND e.id=p_employee
 JOIN public.salons s ON s.id=h.salon_id JOIN public.profiles p ON p.id=s.owner_id
 CROSS JOIN LATERAL generate_series((p_day::timestamp + make_interval(mins=>h.opens_min)) AT TIME ZONE 'Europe/Warsaw',(p_day::timestamp + make_interval(mins=>h.closes_min-svc.duration_min)) AT TIME ZONE 'Europe/Warsaw',interval '15 minutes') slot
 WHERE h.salon_id=p_salon AND h.weekday=extract(dow FROM p_day)::integer AND h.enabled
 AND svc.duration_min BETWEEN 15 AND 720 AND p.status='approved' AND p.account_type='salon'
 AND p_day >= (now() AT TIME ZONE 'Europe/Warsaw')::date AND p_day <= (now() AT TIME ZONE 'Europe/Warsaw')::date + 90 AND slot>now()
 AND NOT EXISTS(SELECT 1 FROM public.appointments a WHERE a.salon_id=p_salon AND a.status='confirmed' AND (a.employee_id=p_employee OR a.employee_id IS NULL) AND (p_exclude IS NULL OR a.id<>p_exclude OR a.client_id IS DISTINCT FROM auth.uid()) AND a.starts_at<slot+make_interval(mins=>svc.duration_min) AND a.starts_at+make_interval(mins=>a.duration_min)>slot)
 AND NOT EXISTS(SELECT 1 FROM public.external_busy_blocks b WHERE b.salon_id=p_salon AND b.starts_at<slot+make_interval(mins=>svc.duration_min) AND b.ends_at>slot)
 ORDER BY slot
$$;
REVOKE EXECUTE ON FUNCTION public.booking_slots(uuid,uuid,uuid,date,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.booking_slots(uuid,uuid,uuid,date,uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.book_appointment_v2(p_salon uuid, p_service uuid, p_employee uuid, p_start timestamptz, p_name text, p_phone text, p_notes text DEFAULT '', p_appointment uuid DEFAULT NULL, p_email text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE svc public.salon_services; result_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT (EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status='approved') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Zaloguj się na zatwierdzone konto'; END IF;
 IF length(trim(p_name))<2 OR length(p_name)>100 OR length(regexp_replace(p_phone,'[^0-9]','','g')) NOT BETWEEN 9 AND 15 OR length(p_phone)>30 OR length(p_notes)>500 THEN RAISE EXCEPTION 'Podaj imię i poprawny numer telefonu'; END IF;
 IF length(p_email)>254 OR (p_email<>'' AND p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN RAISE EXCEPTION 'Podaj poprawny adres e-mail'; END IF;
 IF p_appointment IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.appointments WHERE id=p_appointment AND client_id=auth.uid() AND status='confirmed' AND starts_at>now() AND salon_id=p_salon) THEN RAISE EXCEPTION 'Nie można zmienić tej wizyty'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_salon::text,0));
 SELECT * INTO svc FROM public.salon_services WHERE id=p_service AND salon_id=p_salon;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.booking_slots(p_salon,p_service,p_employee,(p_start AT TIME ZONE 'Europe/Warsaw')::date,p_appointment) b WHERE b.starts_at=p_start) THEN RAISE EXCEPTION 'Termin jest niedostępny. Wybierz inny.'; END IF;
 IF p_appointment IS NULL THEN
  INSERT INTO public.appointments(salon_id,employee_id,client_id,service_id,client_name,client_phone,client_email,service,starts_at,duration_min,notes,price_snapshot) VALUES(p_salon,p_employee,auth.uid(),svc.id,trim(p_name),trim(p_phone),trim(p_email),svc.name,p_start,svc.duration_min,trim(p_notes),svc.price) RETURNING id INTO result_id;
 ELSE
  UPDATE public.appointments SET employee_id=p_employee,service_id=svc.id,service=svc.name,starts_at=p_start,duration_min=svc.duration_min,price_snapshot=svc.price,client_name=trim(p_name),client_phone=trim(p_phone),client_email=trim(p_email) WHERE id=p_appointment AND client_id=auth.uid() AND status='confirmed' AND starts_at>now() RETURNING id INTO result_id;
  IF result_id IS NULL THEN RAISE EXCEPTION 'Nie można zmienić tej wizyty'; END IF;
 END IF;
 RETURN result_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.book_appointment_v2(uuid,uuid,uuid,timestamptz,text,text,text,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.book_appointment_v2(uuid,uuid,uuid,timestamptz,text,text,text,uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_appointment_booking() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.salon_id::text,0));
 IF NEW.duration_min < 15 OR NEW.duration_min > 720 THEN RAISE EXCEPTION 'Czas wizyty musi wynosić od 15 do 720 minut'; END IF;
 IF NEW.status NOT IN ('confirmed','cancelled','completed') THEN RAISE EXCEPTION 'Nieprawidłowy status wizyty'; END IF;
 IF length(NEW.client_email)>254 OR (NEW.client_email<>'' AND NEW.client_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN RAISE EXCEPTION 'Podaj poprawny adres e-mail'; END IF;
 IF NEW.employee_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.salon_employees WHERE id=NEW.employee_id AND salon_id=NEW.salon_id) THEN RAISE EXCEPTION 'Stylistka nie należy do tego salonu'; END IF;
 IF NEW.status='confirmed' AND EXISTS(SELECT 1 FROM public.appointments a WHERE a.salon_id=NEW.salon_id AND a.id<>NEW.id AND a.status='confirmed' AND (a.employee_id IS NULL OR NEW.employee_id IS NULL OR a.employee_id=NEW.employee_id) AND a.starts_at < NEW.starts_at + make_interval(mins=>NEW.duration_min) AND a.starts_at + make_interval(mins=>a.duration_min) > NEW.starts_at) THEN RAISE EXCEPTION 'Ten termin jest już zajęty. Wybierz inny.'; END IF;
 IF NEW.status='confirmed' AND EXISTS(SELECT 1 FROM public.external_busy_blocks b WHERE b.salon_id=NEW.salon_id AND b.starts_at < NEW.starts_at + make_interval(mins=>NEW.duration_min) AND b.ends_at > NEW.starts_at) THEN RAISE EXCEPTION 'Termin jest zajęty w połączonym kalendarzu.'; END IF;
 IF NEW.status='completed' AND NEW.completed_at IS NULL THEN NEW.completed_at=now(); END IF;
 IF NEW.status='confirmed' THEN NEW.completed_at=NULL; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.sync_salon_client() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NEW.client_phone<>'' THEN
  INSERT INTO public.salon_clients(salon_id,client_id,client_name,client_phone,client_email,updated_at)
  VALUES(NEW.salon_id,NEW.client_id,trim(NEW.client_name),trim(NEW.client_phone),trim(NEW.client_email),now())
  ON CONFLICT(salon_id,client_phone) DO UPDATE SET client_id=COALESCE(excluded.client_id,salon_clients.client_id),client_name=excluded.client_name,client_email=excluded.client_email,updated_at=now();
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_salon_client_on_appointment ON public.appointments;
CREATE TRIGGER sync_salon_client_on_appointment AFTER INSERT OR UPDATE OF client_name,client_phone,client_email,client_id ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.sync_salon_client();
INSERT INTO public.salon_clients(salon_id,client_id,client_name,client_phone,client_email)
SELECT DISTINCT ON (salon_id,client_phone) salon_id,client_id,client_name,client_phone,client_email FROM public.appointments WHERE client_phone<>'' ORDER BY salon_id,client_phone,created_at DESC
ON CONFLICT(salon_id,client_phone) DO UPDATE SET client_id=COALESCE(excluded.client_id,salon_clients.client_id),client_email=excluded.client_email,updated_at=now();

CREATE OR REPLACE FUNCTION public.replace_external_busy_blocks(p_salon uuid,p_events jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item jsonb; amount integer:=0; start_value timestamptz; end_value timestamptz; uid_value text;
BEGIN
 IF auth.uid() IS NULL OR NOT (owns_salon(p_salon) OR has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Brak dostępu do kalendarza salonu'; END IF;
 IF jsonb_typeof(p_events)<>'array' OR jsonb_array_length(p_events)>5000 THEN RAISE EXCEPTION 'Nieprawidłowa lista wydarzeń'; END IF;
 DELETE FROM public.external_busy_blocks WHERE salon_id=p_salon;
 FOR item IN SELECT * FROM jsonb_array_elements(p_events) LOOP
  uid_value:=left(item->>'uid',500); start_value:=(item->>'starts_at')::timestamptz; end_value:=(item->>'ends_at')::timestamptz;
  IF uid_value='' OR end_value<=start_value THEN RAISE EXCEPTION 'Nieprawidłowe wydarzenie kalendarza'; END IF;
  INSERT INTO public.external_busy_blocks(salon_id,external_uid,starts_at,ends_at) VALUES(p_salon,uid_value,start_value,end_value) ON CONFLICT(salon_id,external_uid) DO UPDATE SET starts_at=excluded.starts_at,ends_at=excluded.ends_at,updated_at=now();
  amount:=amount+1;
 END LOOP;
 RETURN amount;
END $$;
REVOKE EXECUTE ON FUNCTION public.replace_external_busy_blocks(uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.replace_external_busy_blocks(uuid,jsonb) TO authenticated, service_role;

COMMENT ON COLUMN public.appointments.refill_reminder_sent_at IS 'Set after the 21-day refill reminder is delivered; prevents duplicates.';
COMMENT ON COLUMN public.salon_photos.client_consent IS 'Required for public before/after client photographs.';