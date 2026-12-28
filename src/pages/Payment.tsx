import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { functionErrorMessage } from '@/lib/function-errors';
import { Button } from '@/components/ui/button';
import { CalendarDays, Check, Loader2, Sparkles, X } from 'lucide-react';
import { BookingSummary, type BookingSummaryDetails } from '@/components/BookingSummary';
import { sendBookingConfirmation, type ConfirmationResult } from '@/lib/booking-confirmation';

type Result = { paid: boolean; kind?: 'ai_pack' | 'deposit'; credits?: number; appointmentId?: string | null; bookingError?: string | null; deposit?: number; simulated?: boolean; error?: string };

export default function Payment() {
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const cancelled = params.has('cancelled');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [visit, setVisit] = useState<BookingSummaryDetails | null>(null);
  const [email, setEmail] = useState<ConfirmationResult | null>(null);
  const appointmentId = result?.paid && result.kind === 'deposit' && !result.bookingError ? result.appointmentId : null;
  const deposit = result?.deposit;

  // Po opłaceniu zadatku: szczegóły wizyty do podsumowania i e-mail z potwierdzeniem (wysyłany raz na termin).
  useEffect(() => {
    if (!appointmentId) return;
    let active = true;
    (async () => {
      const { data } = await supabase.rpc('my_appointments');
      const found = (data ?? []).find(a => a.id === appointmentId);
      if (!active || !found) return;
      const { data: salon } = await supabase.from('salons').select('address').eq('id', found.salon_id).maybeSingle();
      if (!active) return;
      setVisit({ title: 'Wizyta potwierdzona', salonName: found.salon_name, salonCity: found.city, salonAddress: salon?.address ?? '', service: found.service, employee: found.employee_name, startsAt: found.starts_at, durationMin: found.duration_min, price: found.price, depositCents: deposit ?? 0 });
    })();
    sendBookingConfirmation(appointmentId).then(r => active && setEmail(r));
    return () => { active = false; };
  }, [appointmentId, deposit]);


  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setError('');
    supabase.functions.invoke<Result>('verify-payment', { body: { session_id: sessionId } }).then(async ({ data, error: invokeError }) => {
      if (!active) return;
      if (invokeError) {
        setError(await functionErrorMessage(invokeError, 'verify-payment', 'Nie udało się sprawdzić płatności.'));
        return;
      }
      if (data && !data.paid && attempt < 5) { setTimeout(() => active && setAttempt(a => a + 1), 2500); return; }
      setResult(data);
    });
    return () => { active = false; };
  }, [sessionId, attempt]);

  const shell = (children: React.ReactNode) => <main className="min-h-screen bg-background flex items-center justify-center px-6"><div className="max-w-lg w-full border border-border bg-card p-8 md:p-10 text-center space-y-5">{children}{result?.simulated && <p className="text-xs text-muted-foreground">Płatność symulowana (tryb testowy) – nic nie zostało pobrane.</p>}</div></main>;

  if (cancelled) return shell(<><X className="mx-auto text-muted-foreground" size={40} /><h1 className="font-display text-4xl">Płatność przerwana</h1><p className="text-muted-foreground">Nic nie zostało pobrane. Możesz wrócić i spróbować ponownie.</p><div className="flex flex-wrap justify-center gap-3"><Button asChild><Link to="/bookings">Rezerwacje</Link></Button><Button asChild variant="outline"><Link to="/#scanner">Skaner AI</Link></Button></div></>);
  if (!sessionId) return shell(<><h1 className="font-display text-4xl">Brak płatności</h1><Button asChild><Link to="/">Strona główna</Link></Button></>);
  if (error) return shell(<><h1 className="font-display text-4xl">Nie udało się potwierdzić</h1><p className="text-destructive">{error}</p><Button onClick={() => setAttempt(a => a + 1)}>Sprawdź ponownie</Button></>);
  if (!result) return shell(<div role="status" className="space-y-4"><Loader2 className="mx-auto animate-spin text-primary" size={36} /><p>Potwierdzamy płatność…</p></div>);
  if (!result.paid) return shell(<><h1 className="font-display text-4xl">Płatność w toku</h1><p className="text-muted-foreground">Stripe jeszcze jej nie potwierdził. Odśwież za chwilę — nie płać ponownie.</p><Button onClick={() => setAttempt(0)}>Odśwież</Button></>);
  if (result.kind === 'ai_pack') return shell(<><Sparkles className="mx-auto text-primary" size={40} /><h1 className="font-display text-4xl">Pakiet dodany</h1><p>Masz teraz {result.credits ?? 'nowe'} wizualizacji do wykorzystania.</p><Button asChild><Link to="/#scanner">Wróć do skanera</Link></Button></>);
  if (result.bookingError) return shell(<><h1 className="font-display text-4xl">Zadatek opłacony</h1><p className="text-destructive">{result.bookingError}</p><p className="text-sm text-muted-foreground">Płatność jest zapisana. Skontaktuj się z salonem, aby ustalić termin lub zwrot.</p><Button asChild><Link to="/bookings?view=mine">Moje wizyty</Link></Button></>);
  if (visit) return <main className="min-h-screen bg-background flex items-center justify-center px-6 py-10"><div className="max-w-xl w-full border border-border bg-card p-8 md:p-10 space-y-5"><BookingSummary details={visit} email={email} />{result.simulated && <p className="text-xs text-muted-foreground">Płatność symulowana (tryb testowy) – nic nie zostało pobrane.</p>}</div></main>;
  return shell(<><Check className="mx-auto text-primary" size={40} /><h1 className="font-display text-4xl">Wizyta potwierdzona</h1><p className="text-muted-foreground">Zadatek został opłacony, a termin zarezerwowany w kalendarzu salonu.</p><Button asChild><Link to="/bookings?view=mine"><CalendarDays /> Moje wizyty</Link></Button></>);
}
