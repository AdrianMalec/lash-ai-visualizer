import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';

const stamp = (value: Date | string) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const response = (body: string, status = 200) => new Response(body, { status, headers: { ...corsHeaders, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET') return response('Niedozwolona metoda', 405);
  try {
    const parsed = z.string().uuid().safeParse(new URL(req.url).searchParams.get('token'));
    if (!parsed.success) return response('Nieprawidłowy kalendarz', 400);
    const url = Deno.env.get('SUPABASE_URL'); const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return response('Kalendarz niedostępny', 500);
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data: connection, error } = await db.from('calendar_connections').select('salon_id').eq('feed_token', parsed.data).maybeSingle();
    if (error || !connection) return response('Kalendarz nie istnieje', 404);
    const from = new Date(Date.now() - 365 * 86400000).toISOString(); const to = new Date(Date.now() + 365 * 86400000).toISOString();
    const { data: appointments, error: appointmentsError } = await db.from('appointments').select('id,starts_at,duration_min').eq('salon_id', connection.salon_id).eq('status', 'confirmed').gte('starts_at', from).lte('starts_at', to).order('starts_at');
    if (appointmentsError) throw appointmentsError;
    const now = stamp(new Date());
    const events = (appointments ?? []).map(appointment => [
      'BEGIN:VEVENT', `UID:${appointment.id}@lashique.app`, `DTSTAMP:${now}`, `DTSTART:${stamp(appointment.starts_at)}`,
      `DTEND:${stamp(new Date(new Date(appointment.starts_at).getTime() + appointment.duration_min * 60000))}`,
      'SUMMARY:Termin zajęty — LASHIQUE', 'TRANSP:OPAQUE', 'STATUS:CONFIRMED', 'END:VEVENT',
    ].join('\r\n')).join('\r\n');
    return response(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LASHIQUE//Kalendarz salonu//PL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:LASHIQUE — zajęte terminy', events, 'END:VCALENDAR'].filter(Boolean).join('\r\n'));
  } catch {
    return response('Nie udało się wygenerować kalendarza', 500);
  }
});
