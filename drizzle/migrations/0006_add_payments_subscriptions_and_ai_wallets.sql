ALTER TABLE public.salons
  ADD COLUMN deposit_percent integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT salons_deposit_percent_check CHECK (deposit_percent BETWEEN 0 AND 100);

ALTER TABLE public.salon_services
  ADD COLUMN price_cents integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT salon_services_price_cents_check CHECK (price_cents >= 0);

UPDATE public.salon_services
SET price_cents = CASE
  WHEN price ~ '\d+(?:[.,]\d{1,2})?'
  THEN round(replace((regexp_match(price, '\d+(?:[.,]\d{1,2})?'))[1], ',', '.')::numeric * 100)::integer
  ELSE 0
END;

ALTER TABLE public.appointments
  ADD COLUMN deposit_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN deposit_status text NOT NULL DEFAULT 'not_required',
  ADD CONSTRAINT appointments_deposit_cents_check CHECK (deposit_cents >= 0),
  ADD CONSTRAINT appointments_deposit_status_check CHECK (deposit_status IN ('not_required', 'pending', 'paid', 'refunded'));

CREATE TABLE public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('ai_pack', 'deposit')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  stripe_session_id text UNIQUE,
  amount integer NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'pln',
  credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
  salon_id uuid REFERENCES public.salons(id) ON DELETE CASCADE,
  booking jsonb,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
GRANT SELECT ON public.payment_orders TO authenticated;
GRANT ALL ON public.payment_orders TO service_role;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins read payment orders"
ON public.payment_orders FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'admin'));
CREATE INDEX payment_orders_user_created_idx ON public.payment_orders (user_id, created_at DESC);

CREATE TABLE public.ai_wallets (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 3 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_wallets TO authenticated;
GRANT ALL ON public.ai_wallets TO service_role;
ALTER TABLE public.ai_wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins read AI wallets"
ON public.ai_wallets FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR public.has_role((select auth.uid()), 'admin'));
INSERT INTO public.ai_wallets (user_id, balance)
SELECT id, 3 FROM public.profiles
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE public.salon_subscriptions (
  salon_id uuid PRIMARY KEY REFERENCES public.salons(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'expired', 'canceled', 'unpaid')),
  trial_ends_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  current_period_end timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.salon_subscriptions TO authenticated;
GRANT ALL ON public.salon_subscriptions TO service_role;
ALTER TABLE public.salon_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins read salon subscriptions"
ON public.salon_subscriptions FOR SELECT TO authenticated
USING (public.owns_salon(salon_id) OR public.has_role((select auth.uid()), 'admin'));
INSERT INTO public.salon_subscriptions (salon_id)
SELECT id FROM public.salons
ON CONFLICT (salon_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles(id,email,account_type,company_name,nip,city,address)
  VALUES (NEW.id, NEW.email,
    CASE WHEN NEW.raw_user_meta_data->>'account_type'='salon' THEN 'salon' ELSE 'user' END,
    left(NEW.raw_user_meta_data->>'company_name',200),
    left(regexp_replace(coalesce(NEW.raw_user_meta_data->>'nip',''),'[^0-9]','','g'),10),
    left(NEW.raw_user_meta_data->>'city',100),
    left(NEW.raw_user_meta_data->>'address',200))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.ai_wallets (user_id, balance) VALUES (NEW.id, 3)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_salon_trial()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.salon_subscriptions (salon_id) VALUES (NEW.id)
  ON CONFLICT (salon_id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER salons_start_trial
AFTER INSERT ON public.salons
FOR EACH ROW EXECUTE FUNCTION public.start_salon_trial();

CREATE OR REPLACE FUNCTION public.consume_ai_credit()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE remaining integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'approved') THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_APPROVED';
  END IF;
  UPDATE public.ai_wallets SET balance = balance - 1, updated_at = now()
  WHERE user_id = auth.uid() AND balance > 0
  RETURNING balance INTO remaining;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_AI_CREDITS'; END IF;
  RETURN remaining;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.consume_ai_credit() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.consume_ai_credit() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.refund_ai_credit(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.ai_wallets SET balance = balance + 1, updated_at = now() WHERE user_id = p_user;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.refund_ai_credit(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_ai_credit(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_paid_booking(p_order uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  purchase public.payment_orders;
  svc public.salon_services;
  result_id uuid;
  requested_start timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Zaloguj się ponownie'; END IF;
  SELECT * INTO purchase FROM public.payment_orders
  WHERE id = p_order AND user_id = auth.uid() AND kind = 'deposit' AND status = 'paid'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nie znaleziono opłaconego zadatku'; END IF;
  IF purchase.appointment_id IS NOT NULL THEN RETURN purchase.appointment_id; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'approved') THEN
    RAISE EXCEPTION 'Konto wymaga akceptacji administratora';
  END IF;

  requested_start := (purchase.booking->>'start')::timestamptz;
  PERFORM pg_advisory_xact_lock(hashtextextended(purchase.salon_id::text, 0));
  SELECT * INTO svc FROM public.salon_services
  WHERE id = (purchase.booking->>'service')::uuid AND salon_id = purchase.salon_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usługa nie jest już dostępna'; END IF;
  IF length(trim(purchase.booking->>'name')) < 2 OR length(purchase.booking->>'name') > 100
     OR length(regexp_replace(purchase.booking->>'phone', '[^0-9]', '', 'g')) NOT BETWEEN 9 AND 15
     OR length(purchase.booking->>'phone') > 30 OR length(coalesce(purchase.booking->>'notes', '')) > 500 THEN
    RAISE EXCEPTION 'Nieprawidłowe dane rezerwacji';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.booking_slots(
      purchase.salon_id,
      svc.id,
      (purchase.booking->>'employee')::uuid,
      (requested_start AT TIME ZONE 'Europe/Warsaw')::date,
      NULL
    ) slot WHERE slot.starts_at = requested_start
  ) THEN RAISE EXCEPTION 'Termin został zajęty podczas płatności. Zadatek jest zapisany; skontaktuj się z salonem.'; END IF;

  INSERT INTO public.appointments(
    salon_id, employee_id, client_id, service_id, client_name, client_phone, service,
    starts_at, duration_min, notes, price_snapshot, deposit_cents, deposit_status
  ) VALUES (
    purchase.salon_id, (purchase.booking->>'employee')::uuid, auth.uid(), svc.id,
    trim(purchase.booking->>'name'), trim(purchase.booking->>'phone'), svc.name,
    requested_start, svc.duration_min, trim(coalesce(purchase.booking->>'notes', '')),
    svc.price, purchase.amount, 'paid'
  ) RETURNING id INTO result_id;
  UPDATE public.payment_orders SET appointment_id = result_id WHERE id = purchase.id;
  RETURN result_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.finalize_paid_booking(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.finalize_paid_booking(uuid) TO authenticated, service_role;