import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CreditCard, Loader2, Lock, Smartphone } from 'lucide-react';
import { AI_PACK, SALON_PLAN, formatPln } from '@/lib/payments';
import { functionErrorMessage } from '@/lib/function-errors';
import { MOCK_BLIK, MOCK_CARDS, formatCardNumber, formatExpiry, payByBlik, payByCard, type MockOutcome } from '@/lib/mock-checkout';

type Order = { amount: number; kind: string; status: string };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Symulowana bramka płatności dla PAYMENTS_MODE=mock – nic nie jest pobierane. */
export default function MockCheckout() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const sessionId = params.get('session_id');
  const subscription = params.get('kind') === 'subscription';
  const [order, setOrder] = useState<Order | null>(null);
  const [loadError, setLoadError] = useState('');
  const [method, setMethod] = useState('card');
  const [card, setCard] = useState({ number: '', expiry: '', cvc: '', name: '' });
  const [blik, setBlik] = useState('');
  const [step, setStep] = useState<'form' | 'processing' | 'blik-confirm'>('form');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sessionId) return;
    supabase.from('payment_orders').select('amount,kind,status').eq('stripe_session_id', sessionId).maybeSingle().then(({ data, error: dbError }) => {
      if (dbError || !data) return setLoadError('Nie znaleziono tej płatności. Zaloguj się na konto, z którego ją rozpoczęto.');
      if (data.status === 'paid') return navigate(`/payment?session_id=${sessionId}`, { replace: true });
      setOrder(data);
    });
  }, [sessionId, navigate]);

  const amount = subscription ? SALON_PLAN.amountCents : order?.amount ?? 0;
  const title = subscription ? 'Abonament salonu LASHIQUE' : order?.kind === 'ai_pack' ? `Pakiet: ${AI_PACK.label}` : 'Zadatek za wizytę';
  const subtitle = subscription ? SALON_PLAN.price : order?.kind === 'deposit' ? 'Wizyta zostanie zarezerwowana po opłaceniu zadatku' : 'Jednorazowo';

  const cancel = () => navigate(subscription ? '/salon?subscription=cancelled' : '/payment?cancelled=1');

  const finish = async (outcome: MockOutcome) => {
    if (!outcome.ok) { setStep('form'); setError(outcome.reason ?? 'Płatność odrzucona'); return; }
    if (subscription) {
      const { data, error: invokeError } = await supabase.functions.invoke<{ url?: string; error?: string }>('create-checkout', { body: { confirm: true } });
      if (invokeError || !data?.url) {
        setStep('form');
        setError(invokeError ? await functionErrorMessage(invokeError, 'create-checkout', 'Nie udało się aktywować abonamentu') : data?.error ?? 'Nie udało się aktywować abonamentu');
        return;
      }
      window.location.href = data.url;
      return;
    }
    navigate(`/payment?session_id=${sessionId}`);
  };

  const pay = async () => {
    setError('');
    if (method === 'card') {
      const outcome = payByCard(card);
      if (!outcome.ok && !outcome.declined) { setError(outcome.reason ?? 'Płatność odrzucona'); return; }
      setStep('processing');
      await wait(1500);
      await finish(outcome);
    } else {
      const outcome = payByBlik(blik);
      if (!outcome.ok && !outcome.declined) { setError(outcome.reason ?? 'Płatność odrzucona'); return; }
      setStep('blik-confirm');
      await wait(2500);
      await finish(outcome);
    }
  };

  const shell = (children: React.ReactNode) => <main className="min-h-screen bg-muted/40 flex items-center justify-center px-4 py-10"><div className="max-w-md w-full space-y-4">{children}</div></main>;

  if (!sessionId && !subscription) return shell(<div className="border border-border bg-card p-8 text-center space-y-4"><h1 className="font-display text-3xl">Brak płatności</h1><Button asChild><Link to="/">Strona główna</Link></Button></div>);
  if (loadError) return shell(<div className="border border-border bg-card p-8 text-center space-y-4"><h1 className="font-display text-3xl">Płatność niedostępna</h1><p className="text-destructive">{loadError}</p><Button asChild><Link to="/">Strona główna</Link></Button></div>);
  if (!subscription && !order) return shell(<div role="status" className="flex justify-center"><Loader2 className="animate-spin text-primary" size={36} /></div>);

  const busy = step !== 'form';
  return shell(<>
    <div className="bg-amber-100 text-amber-900 text-xs text-center px-3 py-2 border border-amber-300">TRYB TESTOWY – symulacja płatności, nic nie zostanie pobrane</div>
    <div className="border border-border bg-card p-6 md:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div><p className="text-xs tracking-[0.3em] uppercase text-primary">LASHIQUE Pay</p><h1 className="font-display text-2xl mt-2">{title}</h1><p className="text-sm text-muted-foreground mt-1">{subtitle}</p></div>
        <p className="font-display text-3xl whitespace-nowrap">{formatPln(amount)}</p>
      </div>

      {step === 'processing' && <div role="status" className="py-10 text-center space-y-3"><Loader2 className="mx-auto animate-spin text-primary" size={36} /><p>Autoryzacja płatności…</p></div>}
      {step === 'blik-confirm' && <div role="status" className="py-10 text-center space-y-3"><Smartphone className="mx-auto text-primary animate-pulse" size={36} /><p>Potwierdź płatność w aplikacji banku…</p><p className="text-xs text-muted-foreground">W symulacji potwierdzenie przychodzi automatycznie.</p></div>}

      {!busy && <Tabs value={method} onValueChange={value => { setMethod(value); setError(''); }}>
        <TabsList className="grid grid-cols-2 w-full"><TabsTrigger value="card"><CreditCard className="mr-2" size={16} /> Karta</TabsTrigger><TabsTrigger value="blik"><Smartphone className="mr-2" size={16} /> BLIK</TabsTrigger></TabsList>
        <TabsContent value="card" className="space-y-4 pt-4">
          <div><Label htmlFor="card-number">Numer karty</Label><Input id="card-number" inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" className="mt-2" value={card.number} onChange={e => setCard({ ...card, number: formatCardNumber(e.target.value) })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="card-expiry">Ważna do</Label><Input id="card-expiry" inputMode="numeric" autoComplete="off" placeholder="MM/RR" className="mt-2" value={card.expiry} onChange={e => setCard({ ...card, expiry: formatExpiry(e.target.value) })} /></div>
            <div><Label htmlFor="card-cvc">CVC</Label><Input id="card-cvc" inputMode="numeric" autoComplete="off" placeholder="123" maxLength={4} className="mt-2" value={card.cvc} onChange={e => setCard({ ...card, cvc: e.target.value.replace(/\D/g, '') })} /></div>
          </div>
          <div><Label htmlFor="card-name">Imię i nazwisko</Label><Input id="card-name" autoComplete="off" className="mt-2" value={card.name} onChange={e => setCard({ ...card, name: e.target.value })} /></div>
          <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Karty testowe</summary><ul className="mt-2 space-y-1">{MOCK_CARDS.map(item => <li key={item.number}><button type="button" className="underline" onClick={() => setCard({ number: item.number, expiry: '12/34', cvc: '123', name: card.name || 'Test Testowa' })}>{item.number}</button> – {item.result}</li>)}</ul><p className="mt-1">Dowolna przyszła data i dowolne CVC.</p></details>
        </TabsContent>
        <TabsContent value="blik" className="space-y-4 pt-4">
          <div><Label htmlFor="blik-code">Kod BLIK</Label><Input id="blik-code" inputMode="numeric" autoComplete="off" placeholder="000 000" maxLength={6} className="mt-2 text-center text-2xl tracking-[0.5em]" value={blik} onChange={e => setBlik(e.target.value.replace(/\D/g, '').slice(0, 6))} /></div>
          <p className="text-xs text-muted-foreground">{MOCK_BLIK.map(item => `${item.code} – ${item.result}`).join(' · ')}</p>
        </TabsContent>
      </Tabs>}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {!busy && <div className="space-y-3">
        <Button className="w-full" size="lg" onClick={pay}><Lock /> Zapłać {formatPln(amount)}</Button>
        <Button className="w-full" variant="ghost" onClick={cancel}>Anuluj i wróć</Button>
      </div>}
    </div>
  </>);
}
