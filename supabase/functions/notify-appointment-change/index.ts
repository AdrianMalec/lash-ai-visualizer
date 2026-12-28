import nodemailer from 'npm:nodemailer@10.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { type BookingEmailDetails, isEmail, resolveSmtpConfig, salonChangeEmail } from '../_shared/booking-email.ts';

/**
 * Powiadamia klientkę e-mailem, gdy salon odwoła jej wizytę albo przeniesie ją na inny termin.
 * Wywołuje ją panel salonu po zapisaniu zmiany. Może ją wywołać tylko właściciel salonu, do którego należy wizyta.
 * Adres: e-mail podany przy rezerwacji, a gdy go brak – e-mail konta klientki. Wizyta bez adresu jest pomijana.
 */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});
const bodySchema = z.object({
  appointment_id: z.string().uuid(),
  change: z.enum(['cancelled', 'rescheduled']),
  previous_starts_at: z.string().datetime({ offset: true }).optional(),
});

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się ponownie' }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Nieprawidłowe dane powiadomienia' }, 400);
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
      .select('id,salon_id,employee_id,client_id,client_name,client_phone,client_email,service,starts_at,duration_min,notes,price_snapshot,deposit_cents,deposit_status,status')
      .eq('id', parsed.data.appointment_id).maybeSingle();
    if (visitError || !visit) return json({ error: 'Nie znaleziono tej wizyty' }, 404);
    const { data: salon } = await db.from('salons').select('name,city,address,owner_id').eq('id', visit.salon_id).maybeSingle();
    if (!salon || salon.owner_id !== auth.user.id) return json({ error: 'Brak dostępu do tej wizyty' }, 403);

    const { change } = parsed.data;
    const expected = change === 'cancelled' ? 'cancelled' : 'confirmed';
    if (visit.status !== expected) return json({ error: 'Stan wizyty nie zgadza się z powiadomieniem' }, 409);

    let recipient = isEmail(visit.client_email) ? visit.client_email : '';
    if (!recipient && visit.client_id) {
      const { data: client } = await db.auth.admin.getUserById(visit.client_id);
      recipient = isEmail(client.user?.email) ? client.user.email : '';
    }
    if (!recipient) return json({ client: 'skipped' });

    const { data: employee } = visit.employee_id
      ? await db.from('salon_employees').select('name').eq('id', visit.employee_id).maybeSingle()
      : { data: null };
    const details: BookingEmailDetails = {
      kind: 'new',
      salonName: salon.name ?? 'Salon', salonCity: salon.city ?? '', salonAddress: salon.address ?? '',
      service: visit.service, employee: employee?.name ?? '', startsAt: visit.starts_at, durationMin: visit.duration_min,
      price: visit.price_snapshot ?? '', depositCents: visit.deposit_status === 'paid' ? visit.deposit_cents ?? 0 : 0,
      clientName: visit.client_name, clientPhone: visit.client_phone, clientEmail: recipient, notes: visit.notes ?? '',
    };

    const transporter = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    try {
      await transporter.sendMail({ from: smtp.from, ...salonChangeEmail(details, change, parsed.data.previous_starts_at) });
    } catch (error) {
      console.error('Change email failed', smtp.host, smtp.port, error instanceof Error ? error.message : 'unknown');
      return json({ client: 'failed', clientEmail: recipient });
    } finally {
      transporter.close();
    }
    // Po zmianie terminu przez salon potwierdzenie dla nowego terminu już wyszło – klientka nie dostanie drugiego.
    if (change === 'rescheduled') {
      await db.from('appointments').update({ confirmation_sent_for: visit.starts_at }).eq('id', visit.id).eq('starts_at', visit.starts_at);
    }
    return json({ client: 'sent', clientEmail: recipient });
  } catch (error) {
    console.error('Appointment change notice failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Nie udało się wysłać powiadomienia do klientki' }, 500);
  }
});
