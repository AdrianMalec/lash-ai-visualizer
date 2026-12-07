import Stripe from 'https://esm.sh/stripe@18.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2.57.2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { SALON_PRODUCT_ID, STRIPE_API_VERSION } from '../_shared/payment-config.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST' && req.method !== 'GET') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się, aby sprawdzić abonament' }, 401);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!url || !serviceKey || !stripeKey) return json({ error: 'Sprawdzanie abonamentu jest niedostępne' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user?.email) return json({ error: 'Zaloguj się ponownie' }, 401);
    const { data: salon, error: salonError } = await db.from('salons').select('id').eq('owner_id', auth.user.id).maybeSingle();
    if (salonError || !salon) return json({ error: 'To konto nie ma przypisanego salonu' }, 404);
    const { data: local } = await db.from('salon_subscriptions').select('*').eq('salon_id', salon.id).maybeSingle();
    const stripe = new Stripe(stripeKey, { apiVersion: STRIPE_API_VERSION });
    const customers = await stripe.customers.list({ email: auth.user.email, limit: 1 });
    const customer = customers.data[0];
    let current: Stripe.Subscription | undefined;
    if (customer) {
      const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 20 });
      current = subscriptions.data.find(item => ['active', 'trialing'].includes(item.status) && item.items.data.some(line => line.price.product === SALON_PRODUCT_ID))
        ?? subscriptions.data.find(item => item.items.data.some(line => line.price.product === SALON_PRODUCT_ID));
    }
    const trialEndsAt = local?.trial_ends_at ?? new Date(Date.now() + 14 * 86400000).toISOString();
    let status = current?.status ?? (new Date(trialEndsAt).getTime() > Date.now() ? 'trialing' : 'expired');
    if (!['active', 'trialing'].includes(status)) status = new Date(trialEndsAt).getTime() > Date.now() ? 'trialing' : status;
    const currentPeriodEnd = current ? new Date(current.current_period_end * 1000).toISOString() : null;
    await db.from('salon_subscriptions').upsert({
      salon_id: salon.id, status, trial_ends_at: trialEndsAt, current_period_end: currentPeriodEnd,
      stripe_customer_id: customer?.id ?? local?.stripe_customer_id,
      stripe_subscription_id: current?.id ?? null, updated_at: new Date().toISOString(),
    });
    return json({
      subscribed: ['active', 'trialing'].includes(status), status,
      subscription_end: currentPeriodEnd, trial_ends_at: trialEndsAt,
    });
  } catch (error) {
    console.error('Subscription check failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Nie udało się sprawdzić abonamentu' }, 500);
  }
});
