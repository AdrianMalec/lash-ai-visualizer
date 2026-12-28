import Stripe from 'npm:stripe@18.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { STRIPE_API_VERSION } from '../_shared/payment-config.ts';
import { resolvePaymentsMode, sessionModeError } from '../_shared/payments-mode.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const bodySchema = z.object({ session_id: z.string().startsWith('cs_').max(255) });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się, aby sprawdzić płatność' }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Nieprawidłowy identyfikator płatności' }, 400);
    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const mode = resolvePaymentsMode(Deno.env.get('PAYMENTS_MODE'));
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!url || !anonKey || !serviceKey || (mode === 'stripe' && !stripeKey)) return json({ error: 'Weryfikacja płatności jest niedostępna' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Zaloguj się, aby sprawdzić płatność' }, 401);
    const { data: order, error: orderError } = await db.from('payment_orders').select('*')
      .eq('stripe_session_id', parsed.data.session_id).eq('user_id', auth.user.id).maybeSingle();
    if (orderError || !order) return json({ error: 'Nie znaleziono tej płatności' }, 404);
    const modeError = sessionModeError(parsed.data.session_id, mode);
    if (modeError) return json({ error: modeError }, 409);
    if (mode === 'stripe') {
      const stripe = new Stripe(stripeKey!, { apiVersion: STRIPE_API_VERSION });
      const session = await stripe.checkout.sessions.retrieve(parsed.data.session_id);
      if (session.client_reference_id !== order.id || session.metadata?.order_id !== order.id) {
        return json({ error: 'Płatność nie pasuje do zamówienia' }, 403);
      }
      if (session.payment_status !== 'paid') return json({ paid: false, status: session.payment_status });
      if (session.amount_total !== order.amount || session.currency !== order.currency) {
        return json({ error: 'Kwota płatności nie zgadza się z zamówieniem' }, 400);
      }
    }
    // W trybie mock zamówienie zapisane przez create-payment (należące do tej osoby) uznajemy za opłacone.

    let bookingError: string | null = null;
    let appointmentId = order.appointment_id;
    if (order.kind === 'ai_pack') {
      const { error: claimError } = await db.rpc('claim_paid_ai_pack', { p_order: order.id });
      if (claimError) throw claimError;
    } else if (order.kind === 'deposit') {
      if (order.status === 'pending') {
        const { error: paidError } = await db.from('payment_orders').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending');
        if (paidError) throw paidError;
      }
      const userDb = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
      const { data: finalized, error: finalizeError } = await userDb.rpc('finalize_paid_booking', { p_order: order.id });
      if (finalizeError) bookingError = finalizeError.message;
      else appointmentId = finalized;
    }
    const { data: wallet } = order.kind === 'ai_pack'
      ? await db.from('ai_wallets').select('balance').eq('user_id', auth.user.id).maybeSingle()
      : { data: null };
    return json({ paid: true, kind: order.kind, credits: wallet?.balance, appointmentId, bookingError, deposit: order.kind === 'deposit' ? order.amount : undefined, simulated: mode === 'mock' });
  } catch (error) {
    console.error('Payment verification failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Nie udało się sprawdzić płatności. Nie ponawiaj zakupu — odśwież ten ekran.' }, 500);
  }
});
