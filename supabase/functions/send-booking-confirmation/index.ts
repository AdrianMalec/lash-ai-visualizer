import nodemailer from 'npm:nodemailer@10.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { type BookingEmailDetails, type EmailMessage, clientEmail, isEmail, resolveSmtpConfig, salonEmail } from '../_shared/booking-email.ts';

/**
 * Wysyła e-mail z potwierdzeniem wizyty do klientki i powiadomienie do salonu.
 * Wywołuje ją frontend po rezerwacji (bez zadatku) i po opłaceniu zadatku.
 * Kolumna appointments.confirmation_sent_for pilnuje, żeby dla jednego terminu
 * maile wyszły tylko raz (odświeżenie strony ich nie powtórzy), a po zmianie terminu poszły ponownie.
 */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const bodySchema = z.object({ appointment_id: z.string().uuid() });
type Delivery = 'sent' | 'failed' | 'skipped';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się ponownie' }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Nieprawidłowy identyfikator wizyty' }, 400);
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceKey) return json({ error: 'Wysyłka e-maili jest niedostępna' }, 500);
    let smtp;
    try { smtp = resolveSmtpConfig(Deno.env.toObject()); } catch (error) {
      console.error('SMTP config error', error instanceof Error ? error.message : 'unknown');
      return json({ error: 'Wysyłka e-maili jest źle skonfigurowana (SMTP_* w supabase/functions/.env)' }, 500);
    }

    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Zaloguj się ponownie' }, 401);

    const { data: visit, error: visitError } = await db.from('appointments')
      .select('id,salon_id,employee_id,client_name,client_phone,client_email,service,starts_at,duration_min,notes,price_snapshot,deposit_cents,deposit_status,status,confirmation_sent_for')
      .eq('id', parsed.data.appointment_id).eq('client_id', auth.user.id).maybeSingle();
    if (visitError || !visit) return json({ error: 'Nie znaleziono tej wizyty' }, 404);
    if (visit.status !== 'confirmed') return json({ error: 'Wizyta nie jest aktywna' }, 409);
    const recipient = isEmail(visit.client_email) ? visit.client_email : auth.user.email ?? '';
    const previous = visit.confirmation_sent_for as string | null;
    if (previous && Date.parse(previous) === Date.parse(visit.starts_at)) {
      return json({ client: 'skipped', salon: 'skipped', alreadySent: true, clientEmail: recipient });
    }

    // Rezerwujemy wysyłkę dla tego terminu; równoległe wywołanie nie przejdzie warunku i nie wyśle drugi raz.
    let claim = db.from('appointments').update({ confirmation_sent_for: visit.starts_at })
      .eq('id', visit.id).eq('starts_at', visit.starts_at);
    claim = previous ? claim.eq('confirmation_sent_for', previous) : claim.is('confirmation_sent_for', null);
    const { data: claimed, error: claimError } = await claim.select('id');
    if (claimError) throw claimError;
    if (!claimed?.length) return json({ client: 'skipped', salon: 'skipped', alreadySent: true, clientEmail: recipient });

    const [{ data: salon }, { data: employee }] = await Promise.all([
      db.from('salons').select('name,city,address,owner_id').eq('id', visit.salon_id).single(),
      visit.employee_id ? db.from('salon_employees').select('name').eq('id', visit.employee_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const { data: owner } = salon?.owner_id
      ? await db.from('profiles').select('email').eq('id', salon.owner_id).maybeSingle()
      : { data: null };

    const details: BookingEmailDetails = {
      kind: previous ? 'rescheduled' : 'new',
      salonName: salon?.name ?? 'Salon', salonCity: salon?.city ?? '', salonAddress: salon?.address ?? '',
      service: visit.service, employee: employee?.name ?? '', startsAt: visit.starts_at, durationMin: visit.duration_min,
      price: visit.price_snapshot ?? '', depositCents: visit.deposit_status === 'paid' ? visit.deposit_cents ?? 0 : 0,
      clientName: visit.client_name, clientPhone: visit.client_phone, clientEmail: recipient, notes: visit.notes ?? '',
    };

    const transporter = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    const send = async (message: EmailMessage | null): Promise<Delivery> => {
      if (!message || !isEmail(message.to)) return 'skipped';
      try {
        await transporter.sendMail({ from: smtp.from, ...message });
        return 'sent';
      } catch (error) {
        console.error('Booking email failed', smtp.host, smtp.port, error instanceof Error ? error.message : 'unknown');
        return 'failed';
      }
    };
    const [client, salonDelivery] = await Promise.all([
      send(clientEmail(details)),
      send(owner?.email ? salonEmail(details, owner.email) : null),
    ]);
    transporter.close();

    // Jeśli mail do klientki nie wyszedł, zwalniamy blokadę, żeby kolejne wywołanie mogło spróbować ponownie.
    if (client === 'failed') {
      await db.from('appointments').update({ confirmation_sent_for: previous }).eq('id', visit.id).eq('confirmation_sent_for', visit.starts_at);
    }
    return json({ client, salon: salonDelivery, clientEmail: recipient });
  } catch (error) {
    console.error('Booking confirmation failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Nie udało się wysłać potwierdzenia wizyty' }, 500);
  }
});
