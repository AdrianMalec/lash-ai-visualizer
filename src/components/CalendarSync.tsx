import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CalendarDays, Check, Clipboard, Loader2, RefreshCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { functionErrorMessage } from '@/lib/function-errors';

type Connection = { salon_id: string; feed_token: string; import_url: string; last_synced_at: string | null; last_error: string };

export function CalendarSync({ salonId }: { salonId: string }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = async () => {
    let { data, error } = await supabase.from('calendar_connections').select('*').eq('salon_id', salonId).maybeSingle();
    if (!data && !error) {
      const inserted = await supabase.from('calendar_connections').insert({ salon_id: salonId }).select('*').single();
      data = inserted.data; error = inserted.error;
    }
    if (error) return toast.error(error.message);
    setConnection(data); setUrl(data?.import_url ?? '');
  };
  useEffect(() => { load(); }, [salonId]);
  const feedUrl = connection ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/calendar-feed?token=${connection.feed_token}` : '';
  const save = async () => {
    if (url && !url.startsWith('https://')) return toast.error('Adres iCal musi zaczynać się od https://');
    setBusy(true);
    const { error } = await supabase.from('calendar_connections').update({ import_url: url.trim(), updated_at: new Date().toISOString() }).eq('salon_id', salonId);
    setBusy(false); if (error) return toast.error(error.message);
    toast.success('Zapisano kalendarz'); await load();
  };
  const sync = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke<{ synced?: number; error?: string }>('calendar-sync', { body: { salon_id: salonId } });
    setBusy(false);
    if (error || data?.error) {
      toast.error(data?.error ?? await functionErrorMessage(error, 'calendar-sync', 'Nie udało się zsynchronizować kalendarza'));
      return load();
    }
    toast.success(`Zsynchronizowano ${data?.synced ?? 0} zajętych terminów`); await load();
  };
  const copy = async () => { await navigator.clipboard.writeText(feedUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  return <div className="max-w-3xl py-6 space-y-6">
    <div><h2 className="font-display text-3xl">Google Calendar i iCal</h2><p className="text-sm text-muted-foreground mt-2">Połącz kalendarz w obu kierunkach. Wydarzenia zewnętrzne blokują rezerwacje, a eksport pokazuje wyłącznie zajęte godziny — bez imion, telefonów i notatek klientek.</p></div>
    <section className="border border-border bg-card p-5 space-y-4"><h3 className="font-display text-2xl flex items-center gap-2"><CalendarDays className="text-primary" />Eksport do Google lub Apple</h3><p className="text-sm text-muted-foreground">W Google Calendar wybierz „Inne kalendarze” → „Od adresu URL” i wklej prywatny adres. W Apple Calendar wybierz „Nowa subskrypcja kalendarza”.</p><Label>Prywatny adres kalendarza</Label><div className="flex flex-col sm:flex-row gap-2"><Input readOnly value={feedUrl} aria-label="Prywatny adres kalendarza" /><Button variant="outline" onClick={copy} disabled={!feedUrl}>{copied ? <Check /> : <Clipboard />}{copied ? 'Skopiowano' : 'Kopiuj'}</Button></div></section>
    <section className="border border-border bg-card p-5 space-y-4"><h3 className="font-display text-2xl">Import zajętych terminów</h3><p className="text-sm text-muted-foreground">Wklej prywatny adres iCal kalendarza Google, Apple lub Outlook. Tytuły i opisy wydarzeń nie są zapisywane.</p><Label htmlFor="ical-url">Adres iCal do importu</Label><Input id="ical-url" type="url" placeholder="https://calendar.google.com/calendar/ical/…" value={url} onChange={e => setUrl(e.target.value)} /><div className="flex flex-wrap gap-2"><Button onClick={save} disabled={busy}><Save /> Zapisz adres</Button><Button variant="outline" onClick={sync} disabled={busy || !url}>{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />} Synchronizuj teraz</Button></div>{connection?.last_synced_at && <p className="text-xs text-muted-foreground">Ostatnia synchronizacja: {new Date(connection.last_synced_at).toLocaleString('pl-PL')}</p>}{connection?.last_error && <p role="alert" className="text-sm text-destructive">{connection.last_error}</p>}</section>
  </div>;
}
