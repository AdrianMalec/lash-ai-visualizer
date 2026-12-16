import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { allowedCalendarUrl, parseIcsBusy } from './ical.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const bodySchema = z.object({ salon_id: z.string().uuid() });

const SYNC_FAILED = 'Nie udało się pobrać kalendarza. Sprawdź prywatny adres iCal i spróbuj ponownie.';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Niedozwolona metoda' }, 405);
  // Po sprawdzeniu dostępu błąd zapisujemy w calendar_connections.last_error, żeby panel salonu go pokazał.
  let saveError: ((message: string) => PromiseLike<unknown>) | null = null;
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Zaloguj się, aby synchronizować kalendarz' }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Nieprawidłowy salon' }, 400);
    const url = Deno.env.get('SUPABASE_URL'); const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !serviceKey || !anonKey) return json({ error: 'Synchronizacja jest niedostępna' }, 500);
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ error: 'Zaloguj się ponownie' }, 401);
    const userDb = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data: connection, error: connectionError } = await userDb.from('calendar_connections').select('import_url').eq('salon_id', parsed.data.salon_id).maybeSingle();
    if (connectionError || !connection) return json({ error: 'Brak dostępu do kalendarza salonu' }, 403);
    saveError = message => userDb.from('calendar_connections').update({ last_error: message, updated_at: new Date().toISOString() }).eq('salon_id', parsed.data.salon_id);
    if (!allowedCalendarUrl(connection.import_url)) return json({ error: 'Podaj prawidłowy adres HTTPS kalendarza Google, Apple lub Outlook' }, 400);
    const response = await fetch(connection.import_url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'text/calendar' } });
    if (!response.ok) throw new Error(`Calendar HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > 3_000_000) throw new Error('Calendar file too large');
    const busy = parseIcsBusy(text);
    const { data: synced, error: syncError } = await userDb.rpc('replace_external_busy_blocks', { p_salon: parsed.data.salon_id, p_events: busy });
    if (syncError) throw syncError;
    const { error: updateError } = await userDb.from('calendar_connections').update({ last_synced_at: new Date().toISOString(), last_error: '', updated_at: new Date().toISOString() }).eq('salon_id', parsed.data.salon_id);
    if (updateError) throw updateError;
    return json({ synced });
  } catch (error) {
    console.error('Calendar sync failed', error instanceof Error ? error.message : 'unknown');
    try { await saveError?.(SYNC_FAILED); } catch { /* błąd zapisu nie zmienia odpowiedzi */ }
    return json({ error: SYNC_FAILED }, 500);
  }
});
