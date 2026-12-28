CREATE INDEX payment_orders_salon_id_idx ON public.payment_orders (salon_id);
CREATE INDEX payment_orders_appointment_id_idx ON public.payment_orders (appointment_id);

CREATE OR REPLACE FUNCTION public.claim_paid_ai_pack(p_order uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  purchase_user uuid;
  purchased_credits integer;
BEGIN
  UPDATE public.payment_orders
  SET status = 'paid', paid_at = now()
  WHERE id = p_order AND kind = 'ai_pack' AND status = 'pending'
  RETURNING user_id, credits INTO purchase_user, purchased_credits;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.ai_wallets (user_id, balance)
  VALUES (purchase_user, purchased_credits)
  ON CONFLICT (user_id) DO UPDATE
  SET balance = public.ai_wallets.balance + EXCLUDED.balance, updated_at = now();
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_paid_ai_pack(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_paid_ai_pack(uuid) TO service_role;