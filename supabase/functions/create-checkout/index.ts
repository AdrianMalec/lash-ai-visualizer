import Stripe from 'npm:stripe@18.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { STRIPE_API_VERSION, salonPlanPriceData } from '../_shared/payment-config.ts';
import { mockPeriodEnd, mockSubscriptionStatus, resolvePaymentsMode } from '../_shared/payments-mode.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się, aby wykupić abonament' }, 401);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const mode = resolvePaymentsMode(Deno.env.get('PAYMENTS_MODE'));
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!url || !serviceKey || (mode === 'stripe' && !stripeKey)) return json({ error: 'Abonamenty są chwilowo niedostępne' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user?.email) return json({ error: 'Zaloguj się ponownie' }, 401);
    const { data: salon, error: salonError } = await db.from('salons').select('id').eq('owner_id', auth.user.id).maybeSingle();
    if (salonError || !salon) return json({ error: 'To konto nie ma przypisanego salonu' }, 404);
    const { data: localSubscription } = await db.from('salon_subscriptions').select('*').eq('salon_id', salon.id).maybeSingle();
    const originHeader = req.headers.get('origin') ?? '';
    const origin = /^https?:\/\//.test(originHeader) ? originHeader : 'http://localhost:8080';

    if (mode === 'mock') {
      // Symulacja: najpierw symulowana bramka /mock-checkout, a po „zapłacie” (confirm: true) abonament aktywny na 30 dni.
      const now = new Date();
      if (mockSubscriptionStatus(localSubscription, now).status === 'active') {
        return json({ error: 'Ten salon ma już aktywny abonament' }, 409);
      }
      const body = await req.json().catch(() => null) as { confirm?: unknown } | null;
      if (body?.confirm !== true) return json({ url: `${origin}/mock-checkout?kind=subscription` });
      const { error: upsertError } = await db.from('salon_subscriptions').upsert({
        salon_id: salon.id, status: 'active', current_period_end: mockPeriodEnd(now),
        ...(localSubscription?.trial_ends_at ? { trial_ends_at: localSubscription.trial_ends_at } : {}),
        updated_at: now.toISOString(),
      });
      if (upsertError) throw new Error('Nie udało się aktywować abonamentu');
      return json({ url: `${origin}/salon?subscription=success` });
    }

    const stripe = new Stripe(stripeKey!, { apiVersion: STRIPE_API_VERSION });
    const customers = await stripe.customers.list({ email: auth.user.email, limit: 1 });
    let customer = customers.data[0];
    if (!customer) customer = await stripe.customers.create({ email: auth.user.email, metadata: { user_id: auth.user.id, salon_id: salon.id } });
    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 20 });
    const existing = subscriptions.data.find(item => ['active', 'trialing'].includes(item.status) && item.metadata?.salon_id === salon.id);
    if (existing) return json({ error: 'Ten salon ma już aktywny abonament lub okres próbny' }, 409);
    const trialEnd = localSubscription?.trial_ends_at ? new Date(localSubscription.trial_ends_at).getTime() : 0;
    const trialDays = Math.max(0, Math.ceil((trialEnd - Date.now()) / 86400000));
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription', customer: customer.id, line_items: [{ price_data: salonPlanPriceData(), quantity: 1 }],
      client_reference_id: salon.id, metadata: { salon_id: salon.id },
      subscription_data: {
        metadata: { salon_id: salon.id, user_id: auth.user.id },
        ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
      },
      success_url: `${origin}/salon?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/salon?subscription=cancelled`,
    });
    await db.from('salon_subscriptions').update({ stripe_customer_id: customer.id, updated_at: new Date().toISOString() }).eq('salon_id', salon.id);
    return json({ url: session.url });
  } catch (error) {
    console.error('Subscription checkout failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: error instanceof Error ? error.message : 'Nie udało się otworzyć abonamentu' }, 500);
  }
});
