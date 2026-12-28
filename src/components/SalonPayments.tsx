import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CreditCard, Loader2, RefreshCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { SALON_PLAN, openCheckout } from '@/lib/payments';

type Sub = { subscribed: boolean; status: string; subscription_end: string | null; trial_ends_at: string; mode?: 'mock' | 'stripe' };
const STATUS: Record<string, string> = { trialing: 'Okres próbny', active: 'Aktywny', past_due: 'Zaległa płatność', expired: 'Wygasł', canceled: 'Anulowany', unpaid: 'Nieopłacony' };
const date = (v: string | null) => (v ? new Date(v).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

export function SalonPayments({ salonId }: { salonId: string }) {
  const [percent, setPercent] = useState(0);
  const [sub, setSub] = useState<Sub | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState('');

  const check = async () => {
    setChecking(true);
    const { data, error } = await supabase.functions.invoke<Sub>('check-subscription', { body: {} });
    setChecking(false);
    if (error || !data) return toast.error('Nie udało się sprawdzić abonamentu');
    setSub(data);
  };
  useEffect(() => {
    supabase.from('salons').select('deposit_percent').eq('id', salonId).single().then(({ data }) => setPercent(data?.deposit_percent ?? 0));
    check();
  }, [salonId]);

  const saveDeposit = async () => {
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) return toast.error('Podaj procent od 0 do 100');
    setBusy('deposit');
    const { error } = await supabase.from('salons').update({ deposit_percent: percent }).eq('id', salonId);
    setBusy('');
    if (error) toast.error(error.message); else toast.success(percent ? `Zadatek ${percent}% zapisany` : 'Zadatek wyłączony');
  };
  const go = async (name: string) => {
    setBusy(name);
    try { await openCheckout(name); } catch (e) { toast.error(e instanceof Error ? e.message : 'Błąd płatności'); setBusy(''); }
  };
  const paid = sub?.status === 'active';
  const simulated = sub?.mode === 'mock';

  return <div className="mt-6 grid lg:grid-cols-2 gap-6">
    <section className="p-6 border border-border bg-card space-y-5">
      <div><p className="text-xs tracking-[0.3em] uppercase text-primary">Abonament LASHIQUE</p><h2 className="font-display text-3xl mt-2">{SALON_PLAN.price}</h2><p className="text-sm text-muted-foreground mt-2">Kalendarz, rezerwacje online, portfolio i dopasowania AI. Pierwsze {SALON_PLAN.trialDays} dni za darmo.</p></div>
      {checking ? <Loader2 className="animate-spin text-primary" /> : sub && <div className="border-y border-border py-4 space-y-1 text-sm">
        <p>Status: <span className="text-primary">{STATUS[sub.status] ?? sub.status}</span></p>
        {sub.status === 'trialing' && !paid && <p className="text-muted-foreground">Okres próbny do {date(sub.trial_ends_at)}</p>}
        {sub.subscription_end && <p className="text-muted-foreground">{simulated ? 'Opłacony do' : 'Następne odnowienie'}: {date(sub.subscription_end)}</p>}
        {simulated && <p className="text-xs text-muted-foreground">Tryb symulacji płatności – nic nie jest pobierane.</p>}
      </div>}
      <div className="flex flex-wrap gap-3">
        {paid ? <Button onClick={() => go('customer-portal')} disabled={!!busy}>{busy === 'customer-portal' ? <Loader2 className="animate-spin" /> : <CreditCard />} {simulated ? 'Anuluj abonament (symulacja)' : 'Zarządzaj abonamentem'}</Button>
          : <Button onClick={() => go('create-checkout')} disabled={!!busy}>{busy === 'create-checkout' ? <Loader2 className="animate-spin" /> : <CreditCard />} Wykup abonament</Button>}
        <Button variant="outline" onClick={check} disabled={checking}><RefreshCw /> Odśwież status</Button>
      </div>
    </section>
    <section className="p-6 border border-border bg-card space-y-5">
      <div><p className="text-xs tracking-[0.3em] uppercase text-primary">Ochrona przed nieobecnością</p><h2 className="font-display text-3xl mt-2">Zadatek online</h2><p className="text-sm text-muted-foreground mt-2">Klientka płaci podany procent ceny usługi przy rezerwacji. Ustaw 0, aby rezerwować bez zadatku. Kwota liczy się z pierwszej liczby w cenie usługi.</p></div>
      <div className="max-w-xs"><Label htmlFor="deposit-percent">Zadatek (% ceny usługi)</Label><Input id="deposit-percent" type="number" min={0} max={100} step={5} className="mt-2" value={percent} onChange={e => setPercent(Number(e.target.value))} /></div>
      <Button onClick={saveDeposit} disabled={!!busy}>{busy === 'deposit' ? <Loader2 className="animate-spin" /> : <Save />} Zapisz zadatek</Button>
    </section>
  </div>;
}
