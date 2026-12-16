import Stripe from 'https://esm.sh/stripe@18.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2.57.2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { STRIPE_API_VERSION } from '../_shared/payment-config.ts';
import { resolvePaymentsMode } from '../_shared/payments-mode.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się, aby zarządzać abonamentem' }, 401);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const mode = resolvePaymentsMode(Deno.env.get('PAYMENTS_MODE'));
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!url || !serviceKey || (mode === 'stripe' && !stripeKey)) return json({ error: 'Zarządzanie abonamentem jest niedostępne' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user?.email) return json({ error: 'Zaloguj się ponownie' }, 401);
    const { data: salon } = await db.from('salons').select('id').eq('owner_id', auth.user.id).maybeSingle();
    if (!salon) return json({ error: 'To konto nie ma przypisanego salonu' }, 404);
    const originHeader = req.headers.get('origin') ?? '';
    const origin = /^https?:\/\//.test(originHeader) ? originHeader : 'http://localhost:8080';
    if (mode === 'mock') {
      // Symulacja nie ma portalu Stripe: „zarządzanie” anuluje abonament, żeby dało się pokazać cały cykl.
      const { error: cancelError } = await db.from('salon_subscriptions')
        .update({ status: 'canceled', current_period_end: null, updated_at: new Date().toISOString() }).eq('salon_id', salon.id);
      if (cancelError) throw new Error('Nie udało się anulować abonamentu');
      return json({ url: `${origin}/salon?tab=payments&subscription=cancelled` });
    }
    const stripe = new Stripe(stripeKey!, { apiVersion: STRIPE_API_VERSION });
    const customers = await stripe.customers.list({ email: auth.user.email, limit: 1 });
    if (!customers.data[0]) return json({ error: 'Najpierw wykup abonament salonu' }, 404);
    const portal = await stripe.billingPortal.sessions.create({ customer: customers.data[0].id, return_url: `${origin}/salon?tab=payments` });
    return json({ url: portal.url });
  } catch (error) {
    console.error('Customer portal failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Nie udało się otworzyć zarządzania abonamentem. Aktywuj portal klienta w ustawieniach Stripe.' }, 500);
  }
});
