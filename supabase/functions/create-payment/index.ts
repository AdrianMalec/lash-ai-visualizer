import Stripe from 'npm:stripe@18.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { AI_PACK_AMOUNT, AI_PACK_CREDITS, CURRENCY, STRIPE_API_VERSION, aiPackPriceData, depositPriceData } from '../_shared/payment-config.ts';
import { mockSessionId, resolvePaymentsMode } from '../_shared/payments-mode.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const phoneSchema = z.string().max(30).refine(value => {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}, 'Podaj poprawny telefon');
const bodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ai_pack') }),
  z.object({
    kind: z.literal('deposit'), salon: z.string().uuid(), service: z.string().uuid(),
    employee: z.string().uuid(), start: z.string().max(60), name: z.string().trim().min(2).max(100),
    phone: phoneSchema, notes: z.string().max(500).optional().default(''),
  }),
]);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się przed płatnością' }, 401);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const mode = resolvePaymentsMode(Deno.env.get('PAYMENTS_MODE'));
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (!url || !serviceKey || (mode === 'stripe' && !stripeKey)) return json({ error: 'Płatności są chwilowo niedostępne' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user?.email) return json({ error: 'Zaloguj się przed płatnością' }, 401);
    const { data: profile } = await db.from('profiles').select('status').eq('id', auth.user.id).maybeSingle();
    if (profile?.status !== 'approved') return json({ error: 'Konto wymaga akceptacji administratora' }, 403);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Sprawdź dane płatności i rezerwacji' }, 400);
    const input = parsed.data;
    const originHeader = req.headers.get('origin') ?? '';
    const origin = /^https?:\/\//.test(originHeader) ? originHeader : 'http://localhost:8080';

    let amount = AI_PACK_AMOUNT;
    let salonId: string | null = null;
    let booking: Record<string, unknown> | null = null;
    if (input.kind === 'deposit') {
      if (!Number.isFinite(Date.parse(input.start))) return json({ error: 'Nieprawidłowy termin rezerwacji' }, 400);
      const [{ data: service, error: serviceError }, { data: salon, error: salonError }] = await Promise.all([
        db.from('salon_services').select('id,salon_id,name,price_cents').eq('id', input.service).eq('salon_id', input.salon).single(),
        db.from('salons').select('id,deposit_percent').eq('id', input.salon).single(),
      ]);
      if (serviceError || salonError || !service || !salon) return json({ error: 'Usługa lub salon nie jest dostępny' }, 404);
      const { data: employee } = await db.from('salon_employees').select('id').eq('id', input.employee).eq('salon_id', input.salon).maybeSingle();
      if (!employee) return json({ error: 'Stylistka nie należy do tego salonu' }, 400);
      const { data: slots, error: slotsError } = await db.rpc('booking_slots', {
        p_salon: input.salon, p_service: input.service, p_employee: input.employee,
        p_day: new Date(input.start).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' }), p_exclude: undefined,
      });
      if (slotsError || !(slots ?? []).some(slot => slot.starts_at === input.start)) {
        return json({ error: 'Ten termin nie jest już dostępny. Wybierz inny.' }, 409);
      }
      amount = Math.round(service.price_cents * salon.deposit_percent / 100);
      if (salon.deposit_percent <= 0 || service.price_cents <= 0 || amount < 50) {
        return json({ error: 'Salon nie ustawił poprawnej kwoty zadatku dla tej usługi' }, 400);
      }
      salonId = input.salon;
      booking = { service: input.service, employee: input.employee, start: input.start, name: input.name, phone: input.phone, notes: input.notes };
    }

    const { data: order, error: orderError } = await db.from('payment_orders').insert({
      user_id: auth.user.id, kind: input.kind, amount, currency: CURRENCY,
      credits: input.kind === 'ai_pack' ? AI_PACK_CREDITS : 0, salon_id: salonId, booking,
    }).select('id').single();
    if (orderError || !order) throw new Error('Nie udało się przygotować zamówienia');

    if (mode === 'mock') {
      // Symulacja: symulowana bramka /mock-checkout, po „zapłacie” wraca na /payment, gdzie verify-payment potwierdza zamówienie.
      const sessionId = mockSessionId(order.id);
      const { error: mockError } = await db.from('payment_orders').update({ stripe_session_id: sessionId }).eq('id', order.id);
      if (mockError) throw new Error('Nie udało się przygotować płatności');
      return json({ url: `${origin}/mock-checkout?session_id=${sessionId}` });
    }

    const stripe = new Stripe(stripeKey!, { apiVersion: STRIPE_API_VERSION });
    const customers = await stripe.customers.list({ email: auth.user.email, limit: 1 });
    const customerId = customers.data[0]?.id;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', customer: customerId, customer_email: customerId ? undefined : auth.user.email,
      line_items: [{ price_data: input.kind === 'deposit' ? depositPriceData(amount) : aiPackPriceData(), quantity: 1 }],
      client_reference_id: order.id, metadata: { order_id: order.id, kind: input.kind },
      payment_intent_data: { metadata: { order_id: order.id, kind: input.kind } },
      success_url: `${origin}/payment?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/payment?cancelled=1`,
    });
    const { error: updateError } = await db.from('payment_orders').update({ stripe_session_id: session.id }).eq('id', order.id);
    if (updateError || !session.url) throw new Error('Nie udało się otworzyć płatności');
    return json({ url: session.url });
  } catch (error) {
    console.error('Payment creation failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: error instanceof Error ? error.message : 'Nie udało się rozpocząć płatności' }, 500);
  }
});
