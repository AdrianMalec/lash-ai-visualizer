-- Akceptacja administratora tylko dla salonów. Konta klientek są aktywne od razu;
-- wystarczy potwierdzenie adresu e-mail (lub logowanie przez Google).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_salon boolean := NEW.raw_user_meta_data->>'account_type' = 'salon';
BEGIN
  INSERT INTO public.profiles(id,email,account_type,status,company_name,nip,city,address)
  VALUES (NEW.id, NEW.email,
    CASE WHEN is_salon THEN 'salon' ELSE 'user' END,
    CASE WHEN is_salon THEN 'pending' ELSE 'approved' END,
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
--> statement-breakpoint
-- Klientki, które czekały na akceptację, stają się aktywne (odrzucone konta zostają odrzucone).
UPDATE public.profiles SET status = 'approved' WHERE account_type = 'user' AND status = 'pending';
