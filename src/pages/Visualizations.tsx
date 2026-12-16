import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CalendarDays, Columns2, Download, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  bookingLink,
  deleteVisualization,
  matchLink,
  expiryLabel,
  listVisualizations,
  VISUALIZATION_TTL_DAYS,
  type SavedVisualization,
} from "@/lib/visualizations";

const MAX_COMPARE = 3;

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("pl-PL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Warsaw" }).format(new Date(iso));

export default function Visualizations() {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [items, setItems] = useState<SavedVisualization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [compare, setCompare] = useState<string[]>([]);
  const compared = compare.map((id) => items.find((v) => v.id === id)).filter((v): v is SavedVisualization => !!v);

  const toggleCompare = (id: string) =>
    setCompare((ids) => {
      if (ids.includes(id)) return ids.filter((x) => x !== id);
      if (ids.length >= MAX_COMPARE) {
        toast(`Porównać można maksymalnie ${MAX_COMPARE} wizualizacje`);
        return ids;
      }
      return [...ids, id];
    });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!uid) {
      setItems([]);
      setLoading(uid === undefined);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    listVisualizations()
      .then((rows) => active && setItems(rows))
      .catch(() => active && setError("Nie udało się pobrać wizualizacji."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [uid, reload]);

  const remove = async (v: SavedVisualization) => {
    setBusy(v.id);
    try {
      await deleteVisualization(v);
      setItems((all) => all.filter((x) => x.id !== v.id));
      setCompare((ids) => ids.filter((x) => x !== v.id));
      toast.success("Usunięto wizualizację");
    } catch {
      toast.error("Nie udało się usunąć wizualizacji");
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container py-5 flex items-center justify-between gap-3">
          <Link to="/" className="font-display text-2xl text-primary">LASHIQUE</Link>
          <Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft /> Start</Link></Button>
        </div>
      </header>
      <div className="container max-w-5xl py-8 md:py-12">
        <p className="text-primary text-xs uppercase">Twój profil</p>
        <h1 className="font-display text-4xl md:text-6xl mt-2">Moje wizualizacje</h1>
        <p className="text-muted-foreground mt-3 mb-8 max-w-2xl">
          Każda wygenerowana stylizacja jest przechowywana na Twoim profilu przez {VISUALIZATION_TTL_DAYS} dni,
          a potem usuwana automatycznie. Zdjęcia widzisz tylko Ty. Zaznacz 2–3 wizualizacje, żeby porównać je obok siebie,
          a potem wybierz jedną – dobierzemy pod nią salony albo od razu umówisz wizytę.
        </p>

        {compared.length >= 2 && (
          <section aria-label="Porównanie wizualizacji" className="mb-12 border border-primary/40 bg-primary/5 p-4 md:p-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="font-display text-3xl flex items-center gap-3"><Columns2 className="text-primary" /> Porównanie</h2>
              <Button variant="ghost" size="sm" onClick={() => setCompare([])}><X /> Wyczyść</Button>
            </div>
            <div className={`grid gap-4 ${compared.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
              {compared.map((v) => (
                <figure key={v.id} className="bg-card border border-border flex flex-col">
                  <div className="bg-background flex items-center justify-center aspect-[3/4]">
                    {v.url && <img src={v.url} alt={`Wizualizacja: ${v.style_name}`} className="w-full h-full object-contain" />}
                  </div>
                  <figcaption className="p-4 flex-1 flex flex-col gap-1">
                    <span className="font-display text-2xl break-words">{v.style_name || "Stylizacja"}</span>
                    {v.note && <span className="text-sm text-muted-foreground">{v.note}</span>}
                    <span className="text-xs text-muted-foreground">{dateTime(v.created_at)}</span>
                    <div className="mt-auto pt-3 grid gap-2">
                      <Button asChild><Link to={matchLink(v.id)}><Sparkles /> Wybieram tę – dopasuj salony</Link></Button>
                      <Button asChild variant="outline"><Link to={bookingLink(v)}><CalendarDays /> Umów wizytę z tą stylizacją</Link></Button>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {loading ? (
          <div role="status" className="py-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : !uid ? (
          <div className="py-8 space-y-4">
            <p>Zaloguj się, aby zobaczyć swoje wizualizacje.</p>
            <Button asChild><Link to="/auth?next=%2Fvisualizations">Zaloguj się</Link></Button>
          </div>
        ) : error ? (
          <div role="alert" className="space-y-3">
            <p>{error}</p>
            <Button variant="outline" onClick={() => setReload((v) => v + 1)}>Spróbuj ponownie</Button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-8 space-y-4">
            <p className="text-muted-foreground">Nie masz wizualizacji z ostatnich {VISUALIZATION_TTL_DAYS} dni.</p>
            <Button asChild><Link to="/#scanner"><Sparkles /> Wygeneruj wizualizację</Link></Button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((v) => (
              <article key={v.id} className={`border bg-card flex flex-col ${compare.includes(v.id) ? "border-primary" : "border-border"}`}>
                <div className="bg-background flex items-center justify-center aspect-[3/4]">
                  {v.url ? (
                    <img src={v.url} alt={`Wizualizacja: ${v.style_name}`} className="w-full h-full object-contain" loading="lazy" />
                  ) : (
                    <span className="text-sm text-muted-foreground">Obraz niedostępny</span>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col gap-1">
                  <h2 className="font-display text-2xl break-words">{v.style_name || "Stylizacja"}</h2>
                  {v.note && <p className="text-sm text-muted-foreground">{v.note}</p>}
                  <p className="text-xs text-muted-foreground">{dateTime(v.created_at)}</p>
                  <p className="text-xs text-primary">{expiryLabel(v.expires_at)}</p>
                  <label className="flex items-center gap-2 text-sm mt-2 cursor-pointer">
                    <Checkbox checked={compare.includes(v.id)} onCheckedChange={() => toggleCompare(v.id)} aria-label={`Porównaj: ${v.style_name}`} />
                    Porównaj
                  </label>
                  <div className="pt-3 grid gap-2">
                    <Button asChild size="sm"><Link to={matchLink(v.id)}><Sparkles /> Dopasuj salony</Link></Button>
                    <Button asChild size="sm" variant="outline"><Link to={bookingLink(v)}><CalendarDays /> Umów wizytę</Link></Button>
                  </div>
                  <div className="mt-auto pt-2 grid grid-cols-2 gap-2">
                    <Button asChild variant="outline" size="sm" disabled={!v.url}>
                      <a href={v.url} download={`wizualizacja-${v.style || "rzesy"}.jpg`} target="_blank" rel="noreferrer"><Download /> Pobierz</a>
                    </Button>
                    <Button variant="ghost" size="sm" disabled={busy === v.id} onClick={() => remove(v)}>
                      {busy === v.id ? <Loader2 className="animate-spin" /> : <Trash2 />} Usuń
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
