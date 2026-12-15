import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { SignaturePad } from '@/components/SignaturePad';
import { canReview, refillDate, validEmail, validMapping, type LashMappingInput } from '@/lib/crm';
import { CalendarClock, FileSignature, Loader2, Plus, Save, UserRound } from 'lucide-react';
import { toast } from 'sonner';

type Client = { id: string; client_name: string; client_phone: string; client_email: string; notes: string };
type Mapping = LashMappingInput & { id: string; created_at: string };
type Consent = { id: string; signed_at: string; photo_consent: boolean; answers: Record<string, string> };
type Visit = { id: string; starts_at: string; completed_at: string | null; service: string; status: string };
const emptyClient = { client_name: '', client_phone: '', client_email: '', notes: '' };
const emptyMapping: LashMappingInput = { inner_mm: 8, center_mm: 11, outer_mm: 13, curl: 'C', thickness: '0.07', density: 'naturalna', notes: '' };
const questions = [
  ['allergy', 'Alergia na klej lub cyjanoakryl'],
  ['eyes', 'Choroby lub stany zapalne oczu'],
  ['pregnancy', 'Ciąża lub karmienie piersią'],
  ['medicines', 'Leki lub zabiegi okulistyczne'],
] as const;

export function ClientCards({ salonId }: { salonId: string }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState(emptyClient);
  const [mapping, setMapping] = useState<LashMappingInput>(emptyMapping);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [photoConsent, setPhotoConsent] = useState(false);
  const [signature, setSignature] = useState('');
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const selected = useMemo(() => clients.find(client => client.id === selectedId), [clients, selectedId]);

  const loadClients = async () => {
    const { data, error } = await supabase.from('salon_clients').select('id,client_name,client_phone,client_email,notes').eq('salon_id', salonId).order('client_name');
    if (error) toast.error(error.message); else setClients(data ?? []);
    setLoading(false);
  };
  useEffect(() => { loadClients(); }, [salonId]);
  useEffect(() => {
    setForm(selected ? { client_name: selected.client_name, client_phone: selected.client_phone, client_email: selected.client_email, notes: selected.notes } : emptyClient);
    setAnswers({}); setPhotoConsent(false); setSignature('');
    if (!selected) { setMappings([]); setConsents([]); setVisits([]); return; }
    supabase.from('lash_mappings').select('*').eq('salon_client_id', selected.id).order('created_at', { ascending: false }).then(({ data }) => setMappings((data ?? []) as Mapping[]));
    supabase.from('health_consents').select('id,signed_at,photo_consent,answers').eq('salon_client_id', selected.id).order('signed_at', { ascending: false }).then(({ data }) => setConsents((data ?? []) as Consent[]));
    supabase.from('appointments').select('id,starts_at,completed_at,service,status').eq('salon_id', salonId).eq('client_phone', selected.client_phone).order('starts_at', { ascending: false }).then(({ data }) => setVisits(data ?? []));
  }, [selected, salonId]);

  const saveClient = async () => {
    if (form.client_name.trim().length < 2 || !/^\d{9,15}$/.test(form.client_phone.replace(/\D/g, '')) || !validEmail(form.client_email)) return toast.error('Podaj imię, poprawny telefon i e-mail');
    setBusy(true);
    const payload = { ...form, client_name: form.client_name.trim(), client_phone: form.client_phone.trim(), client_email: form.client_email.trim(), salon_id: salonId };
    const { data, error } = selected
      ? await supabase.from('salon_clients').update(payload).eq('id', selected.id).select('id').single()
      : await supabase.from('salon_clients').insert(payload).select('id').single();
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success('Zapisano kartę klientki'); setSelectedId(data.id); await loadClients();
  };
  const saveMapping = async () => {
    if (!selected || !validMapping(mapping)) return toast.error('Długości rzęs muszą wynosić 4–20 mm');
    const { error } = await supabase.from('lash_mappings').insert({ ...mapping, salon_id: salonId, salon_client_id: selected.id, notes: mapping.notes.trim() });
    if (error) return toast.error(error.message);
    toast.success('Zapisano mapę rzęs'); setMapping(emptyMapping);
    const { data } = await supabase.from('lash_mappings').select('*').eq('salon_client_id', selected.id).order('created_at', { ascending: false }); setMappings((data ?? []) as Mapping[]);
  };
  const saveConsent = async () => {
    if (!selected || !signature || questions.some(([key]) => !answers[key])) return toast.error('Uzupełnij cały wywiad i podpis');
    setBusy(true);
    const { error } = await supabase.from('health_consents').insert({ salon_id: salonId, salon_client_id: selected.id, answers, signature_data: signature, photo_consent: photoConsent });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success('Zapisano podpisany wywiad'); setSignature(''); setAnswers({}); setPhotoConsent(false);
    const { data } = await supabase.from('health_consents').select('id,signed_at,photo_consent,answers').eq('salon_client_id', selected.id).order('signed_at', { ascending: false }); setConsents((data ?? []) as Consent[]);
  };
  const completed = visits.filter(visit => canReview(visit.status));
  const nextRefill = completed[0] ? refillDate(completed[0].completed_at ?? completed[0].starts_at) : null;

  return <div className="mt-6 grid lg:grid-cols-[280px,1fr] gap-6">
    <aside className="border border-border bg-card p-4 h-fit">
      <div className="flex items-center justify-between gap-3 mb-4"><h2 className="font-display text-2xl">Klientki</h2><Button size="icon" variant="outline" aria-label="Nowa klientka" onClick={() => setSelectedId('')}><Plus /></Button></div>
      {loading ? <Loader2 className="animate-spin" /> : <div className="space-y-1 max-h-[520px] overflow-y-auto">{clients.map(client => <button key={client.id} onClick={() => setSelectedId(client.id)} className={`w-full text-left p-3 border ${selectedId === client.id ? 'border-primary bg-primary/5' : 'border-transparent'}`}><span className="block font-medium">{client.client_name}</span><span className="text-xs text-muted-foreground">{client.client_phone}</span></button>)}{clients.length === 0 && <p className="text-sm text-muted-foreground">Karty powstaną automatycznie po wizytach. Możesz też dodać klientkę ręcznie.</p>}</div>}
    </aside>
    <div className="space-y-8 min-w-0">
      <section className="border border-border bg-card p-5 md:p-6">
        <h2 className="font-display text-3xl flex items-center gap-3"><UserRound className="text-primary" />{selected ? selected.client_name : 'Nowa karta klientki'}</h2>
        <div className="grid sm:grid-cols-2 gap-4 mt-5"><div><Label>Imię i nazwisko</Label><Input className="mt-2" value={form.client_name} onChange={e => setForm({ ...form, client_name: e.target.value })} /></div><div><Label>Telefon</Label><Input className="mt-2" value={form.client_phone} onChange={e => setForm({ ...form, client_phone: e.target.value })} /></div><div><Label>E-mail</Label><Input type="email" className="mt-2" value={form.client_email} onChange={e => setForm({ ...form, client_email: e.target.value })} /></div><div><Label>Notatki</Label><Input className="mt-2" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={1000} /></div></div>
        <Button className="mt-4" onClick={saveClient} disabled={busy}><Save /> Zapisz kartę</Button>
        {nextRefill && <div className="mt-5 border border-primary/30 p-4 flex gap-3 items-start"><CalendarClock className="text-primary shrink-0" /><div><p className="font-medium">Sugerowane uzupełnienie: {nextRefill.toLocaleDateString('pl-PL')}</p><p className="text-xs text-muted-foreground mt-1">21 dni od ostatniej zrealizowanej wizyty. Wysyłka przypomnienia wymaga skonfigurowanego kanału powiadomień.</p></div></div>}
      </section>

      <section className="border border-border bg-card p-5 md:p-6">
        <h2 className="font-display text-3xl">Mapa rzęs</h2><p className="text-sm text-muted-foreground mt-1">Zapisz schemat wykonanej stylizacji, aby powtórzyć go przy kolejnej wizycie.</p>
        <div className="grid grid-cols-3 gap-3 mt-5">{([['inner_mm','Wewnętrzny kącik'],['center_mm','Środek'],['outer_mm','Zewnętrzny kącik']] as const).map(([key,label]) => <div key={key}><Label>{label} (mm)</Label><Input type="number" min={4} max={20} className="mt-2" value={mapping[key]} onChange={e => setMapping({ ...mapping, [key]: Number(e.target.value) })} /></div>)}</div>
        <div className="grid grid-cols-3 gap-3 mt-4"><div><Label>Skręt</Label><Input className="mt-2" value={mapping.curl} onChange={e => setMapping({ ...mapping, curl: e.target.value })} maxLength={20} /></div><div><Label>Grubość</Label><Input className="mt-2" value={mapping.thickness} onChange={e => setMapping({ ...mapping, thickness: e.target.value })} maxLength={20} /></div><div><Label>Gęstość</Label><Input className="mt-2" value={mapping.density} onChange={e => setMapping({ ...mapping, density: e.target.value })} maxLength={40} /></div></div>
        <Label className="block mt-4 mb-2">Uwagi do stylizacji</Label><Textarea value={mapping.notes} onChange={e => setMapping({ ...mapping, notes: e.target.value })} maxLength={1000} />
        <Button className="mt-4" onClick={saveMapping} disabled={!selected}><Plus /> Dodaj mapę do historii</Button>
        {mappings.length > 0 && <div className="mt-5 space-y-2">{mappings.map(item => <div key={item.id} className="border-t border-border pt-3 text-sm"><span className="text-primary">{item.inner_mm} / {item.center_mm} / {item.outer_mm} mm</span> · skręt {item.curl} · {item.thickness} · {item.density}<span className="block text-xs text-muted-foreground mt-1">{new Date(item.created_at).toLocaleDateString('pl-PL')}{item.notes && ` · ${item.notes}`}</span></div>)}</div>}
      </section>

      <section className="border border-border bg-card p-5 md:p-6">
        <h2 className="font-display text-3xl flex items-center gap-3"><FileSignature className="text-primary" />Wywiad i zgody</h2><p className="text-sm text-muted-foreground mt-1">Wypełnij z klientką przed zabiegiem. Odpowiedzi i podpis są widoczne tylko w panelu salonu.</p>
        <div className="mt-5 space-y-3">{questions.map(([key,label]) => <div key={key} className="grid sm:grid-cols-[1fr,140px] gap-2 items-center"><Label>{label}</Label><select aria-label={label} className="h-10 bg-background border border-input px-3 text-sm" value={answers[key] ?? ''} onChange={e => setAnswers({ ...answers, [key]: e.target.value })}><option value="">— wybierz —</option><option value="no">Nie</option><option value="yes">Tak</option></select></div>)}</div>
        <label className="flex items-start gap-3 mt-5 text-sm"><Checkbox checked={photoConsent} onCheckedChange={value => setPhotoConsent(value === true)} /><span>Klientka wyraża zgodę na publikację zdjęć przed/po w portfolio salonu. Zgoda nie jest warunkiem zabiegu.</span></label>
        <div className="mt-5"><Label>Podpis klientki</Label><div className="mt-2"><SignaturePad onChange={setSignature} /></div></div>
        <Button className="mt-4" onClick={saveConsent} disabled={!selected || busy}>{busy ? <Loader2 className="animate-spin" /> : <FileSignature />} Zapisz podpisany wywiad</Button>
        {consents.length > 0 && <div className="mt-5 space-y-2">{consents.map(consent => <p key={consent.id} className="text-sm border-t border-border pt-3">Podpisano {new Date(consent.signed_at).toLocaleString('pl-PL')} · zgoda na zdjęcia: <span className="text-primary">{consent.photo_consent ? 'tak' : 'nie'}</span></p>)}</div>}
      </section>
    </div>
  </div>;
}
