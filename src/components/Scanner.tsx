import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useStyles } from "@/lib/data";
import { Upload, Check, Sparkles, Loader2, RefreshCw, ImagePlus, X, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { approveVisualization, clearSalonMatches } from "@/lib/salon-matching";
import { styleNote } from "@/lib/booking";
import { AI_PACK, openCheckout } from "@/lib/payments";
import { normalizePhoto, padForAi, restoreFrame } from "@/lib/image-frame";
import { saveVisualization, VISUALIZATION_TTL_DAYS } from "@/lib/visualizations";
import { Link, useNavigate } from "react-router-dom";

type UiStyle = { id: string; name: string; img: string; description: string };

const engines = [
  { id: "pro", name: "Pro", desc: "Najwyższy realizm" },
  { id: "fast", name: "Fast", desc: "Najszybszy" },
  { id: "classic", name: "Classic", desc: "Zbalansowany" },
];

const curls = ["J", "B", "C", "CC", "D", "L", "M"];
const thicknesses = ["0.03", "0.05", "0.07", "0.10"];
const modes = [
  { id: "preset", name: "Gotowe stylizacje", desc: "Propozycje AI", icon: Sparkles },
  { id: "reference", name: "Zdjęcie inspiracji", desc: "Np. z Pinteresta", icon: ImagePlus },
  { id: "custom", name: "Własne parametry", desc: "Skręt, długość, efekt", icon: SlidersHorizontal },
] as const;
type Mode = (typeof modes)[number]["id"];
const densities = [
  { id: "natural", name: "Naturalna" },
  { id: "medium", name: "Średnia" },
  { id: "full", name: "Pełna" },
  { id: "mega", name: "Mega" },
];

const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(file);
  });

export const Scanner = () => {
  const dbStyles = useStyles();
  const styles: UiStyle[] = useMemo(
    () => dbStyles.map((s) => ({ id: s.slug, name: s.name, img: s.img, description: s.description })),
    [dbStyles],
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (styles.length && !styles.find((s) => s.id === activeId)) setActiveId(styles[0].id);
  }, [styles, activeId]);
  const active: UiStyle = styles.find((s) => s.id === activeId) ?? { id: "", name: "", img: "", description: "" };
  const setActive = (s: UiStyle) => setActiveId(s.id);
  const [engine, setEngine] = useState("pro");
  const [mode, setMode] = useState<Mode>("preset");
  const [curl, setCurl] = useState("C");
  const [lengthMm, setLengthMm] = useState(11);
  const [thickness, setThickness] = useState("0.07");
  const [density, setDensity] = useState("medium");
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [sourceSize, setSourceSize] = useState<{ width: number; height: number } | null>(null);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [resultStyle, setResultStyle] = useState<UiStyle | null>(null);
  const [resultNote, setResultNote] = useState("");
  const [saved, setSaved] = useState(false);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [decision, setDecision] = useState<"pending" | "approved" | "rejected">("pending");
  const inputRef = useRef<HTMLInputElement>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [buying, setBuying] = useState(false);
  useEffect(() => {
    const load = async (uid?: string) => {
      if (!uid) return setCredits(null);
      const { data } = await supabase.from("ai_wallets").select("balance").eq("user_id", uid).maybeSingle();
      setCredits(data?.balance ?? 0);
    };
    supabase.auth.getSession().then(({ data }) => load(data.session?.user.id));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => load(s?.user.id), 0); });
    return () => sub.subscription.unsubscribe();
  }, []);
  const buyPack = async () => {
    setBuying(true);
    try { await openCheckout("create-payment", { kind: "ai_pack" }); } catch (e) { toast.error(e instanceof Error ? e.message : "Błąd płatności"); setBuying(false); }
  };

  const onUpload = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Maksymalny rozmiar zdjęcia to 8 MB");
      return;
    }
    let photo: { image: string; width: number; height: number };
    try {
      photo = await normalizePhoto(await fileToDataUrl(file));
    } catch {
      toast.error("Nie udało się odczytać zdjęcia. Wybierz plik JPG, PNG lub WebP.");
      return;
    }
    setSourceImage(photo.image);
    setSourceSize({ width: photo.width, height: photo.height });
    setResultImage(null);
    setResultStyle(null);
    clearSalonMatches();
    setDecision("pending");
  };

  const onReferenceUpload = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Maksymalny rozmiar inspiracji to 4 MB");
      return;
    }
    setReferenceImage(await fileToDataUrl(file));
    toast.success("Dodano inspirację — AI skopiuje z niej rzęsy");
  };

  const generate = async (styleOverride?: UiStyle) => {
    if (!sourceImage) {
      toast.error("Najpierw wgraj swoje zdjęcie");
      return;
    }
    if (mode === "reference" && !referenceImage) {
      toast.error("Wgraj zdjęcie inspiracji z rzęsami");
      return;
    }
    const chosen: UiStyle =
      styleOverride ??
      (mode === "preset"
        ? active
        : mode === "reference"
          ? { id: "reference", name: "Inspiracja ze zdjęcia", img: "", description: "" }
          : { id: "custom", name: "Własna stylizacja", img: "", description: "" });
    if (!chosen.id) return;
    if (styleOverride) setActive(styleOverride);
    setLoading(true);
    setResultImage(null);
    setResultStyle(null);
    clearSalonMatches();
    setDecision("pending");
    try {
      // Zdjęcie jest dopełniane do proporcji obsługiwanej przez model, a z wyniku wycinany jest
      // dokładnie oryginalny kadr – dzięki temu nic nie jest przycinane ani rozciągane.
      const padded = await padForAi(sourceImage);
      const { data, error } = await supabase.functions.invoke("lash-tryon", {
        body: {
          imageUrl: padded.image,
          aspectRatio: padded.frame.aspectRatio,
          style: mode === "preset" ? chosen.id : undefined,
          engine,
          customDescription:
            mode === "preset"
              ? `${chosen.name}. ${chosen.description}`.slice(0, 400)
              : mode === "reference"
                ? "Stylizacja rzęs dokładnie według załączonego zdjęcia referencyjnego — skopiuj wyłącznie rzęsy."
                : `Indywidualna stylizacja rzęs: skręt ${curl}, długość ${lengthMm} mm, włókna ${thickness} mm, gęstość ${density}.`,
          referenceImageUrl: mode === "reference" ? referenceImage ?? undefined : undefined,
          params: mode === "custom" ? { lengthMm, curl, thickness, density } : undefined,
        },
      });
      if (error) {
        let msg = "Coś poszło nie tak";
        try {
          const body = await (error as { context?: Response }).context?.json();
          if (body?.error) msg = body.error;
          if (body?.code === "NO_AI_CREDITS") setCredits(0);
        } catch {
          /* zostaw domyślny komunikat */
        }
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.image) throw new Error("Brak obrazu w odpowiedzi");
      if (typeof data.credits === "number") setCredits(data.credits);
      const image = sourceSize ? await restoreFrame(data.image, padded.frame, sourceSize.width, sourceSize.height) : data.image;
      const note = styleNote(mode === "custom" ? { mode, curl, lengthMm, thickness, density } : { mode, name: chosen.name });
      setResultImage(image);
      setResultStyle(chosen);
      setResultNote(note);
      toast.success(`Stylizacja ${chosen.name} gotowa`);
      setSaved(false);
      saveVisualization({ image, style: chosen.id, styleName: chosen.name, note })
        .then(() => setSaved(true))
        .then(() => toast(`Zapisano na Twoim profilu na ${VISUALIZATION_TTL_DAYS} dni`, {
          action: { label: "Moje wizualizacje", onClick: () => navigate("/visualizations") },
        }))
        .catch((e) => {
          console.error("Zapis wizualizacji:", e);
          toast.error("Nie udało się zapisać wizualizacji na profilu");
        });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Coś poszło nie tak";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const approve = () => {
    if (!resultImage || !resultStyle) return;
    setDecision("approved");
    approveVisualization({ style: resultStyle.id, image: resultImage, note: resultNote });
    toast.success("Świetnie! Dobieramy salony pod tę stylizację");
    setTimeout(() => {
      document.getElementById("salons")?.scrollIntoView({ behavior: "smooth" });
    }, 200);
  };

  const reject = () => {
    setDecision("rejected");
    setResultImage(null);
    setResultStyle(null);
    clearSalonMatches();
    toast("Spróbuj innej stylizacji poniżej", { icon: "✨" });
  };

  const reset = () => {
    setSourceImage(null);
    setSourceSize(null);
    setResultImage(null);
    setResultStyle(null);
    clearSalonMatches();
    setDecision("pending");
  };

  const suggestions = styles.filter((s) => s.id !== active.id);
  const displayed = resultImage ?? sourceImage;
  // Ramka podglądu przyjmuje proporcje zdjęcia (w rozsądnych granicach), a obraz jest
  // wyświetlany w całości (object-contain) – bez obcinania brzegów.
  const frameRatio = sourceSize ? Math.min(16 / 9, Math.max(9 / 16, sourceSize.width / sourceSize.height)) : 3 / 4;

  return (
    <section id="scanner" className="relative py-32 overflow-hidden">
      <div className="container">
        <div className="text-center mb-20 animate-float-in">
          <span className="text-xs tracking-[0.4em] text-primary uppercase">02 — Try-on</span>
          <h2 className="font-display text-5xl md:text-7xl mt-4 mb-6">
            Zobacz <span className="text-gold italic">siebie</span> w nowych rzęsach
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto font-light">
            Wgraj swoje zdjęcie, wybierz stylizację — AI nałoży ją fotorealistycznie na Twoje oczy
            w kilka sekund.
          </p>
        </div>

        <div className="grid lg:grid-cols-[1.1fr,1fr] gap-12 items-center">
          {/* Preview frame */}
          <div className="relative">
            <div
              className="relative max-w-md max-h-[80vh] mx-auto bg-card border border-border overflow-hidden shadow-deep"
              style={{ aspectRatio: frameRatio }}
            >
              {!displayed && (
                <button
                  onClick={() => inputRef.current?.click()}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-4 hover:bg-primary/5 transition-luxe group"
                >
                  <div className="w-20 h-20 rounded-full border border-primary/40 flex items-center justify-center group-hover:border-primary group-hover:shadow-glow transition-luxe">
                    <ImagePlus size={28} className="text-primary" />
                  </div>
                  <div className="text-center px-8">
                    <div className="font-display text-2xl mb-2">Wgraj swoje zdjęcie</div>
                    <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                      Najlepiej selfie en face
                    </div>
                  </div>
                </button>
              )}

              {displayed && (
                <>
                  <img
                    src={displayed}
                    alt="Twoje zdjęcie z nałożoną stylizacją rzęs"
                    className="w-full h-full object-contain"
                  />
                  {loading && (
                    <>
                      <div className="absolute inset-0 bg-background/40 backdrop-blur-sm" />
                      <div className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-primary/40 to-transparent animate-scan pointer-events-none" />
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="text-primary animate-spin" size={32} />
                        <span className="text-[10px] tracking-[0.3em] text-primary uppercase">
                          AI generuje try-on...
                        </span>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* Corner brackets */}
              {[
                "top-4 left-4 border-l border-t",
                "top-4 right-4 border-r border-t",
                "bottom-4 left-4 border-l border-b",
                "bottom-4 right-4 border-r border-b",
              ].map((c) => (
                <div key={c} className={`absolute ${c} border-primary w-8 h-8 pointer-events-none`} />
              ))}

              {displayed && (
                <div className="absolute top-6 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 bg-background/70 backdrop-blur-md border border-primary/30">
                  <span className="w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
                  <span className="text-[10px] tracking-[0.3em] text-primary uppercase">
                    {resultImage ? "AI Result" : "Original"}
                  </span>
                </div>
              )}

            </div>

            {resultImage && (
              <div className="mt-4 max-w-md mx-auto p-4 bg-card border border-border">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] tracking-[0.3em] text-muted-foreground uppercase">
                    Stylizacja
                  </span>
                  <span className="text-[10px] text-primary">AI generated</span>
                </div>
                <div className="font-display text-2xl">{resultStyle?.name}</div>
                {saved && <Link to="/visualizations" className="mt-2 inline-block text-[10px] tracking-[0.2em] uppercase text-muted-foreground hover:text-primary transition-luxe">
                  Zapisane na profilu przez {VISUALIZATION_TTL_DAYS} dni →
                </Link>}
              </div>
            )}

            {sourceImage && (
              <button
                onClick={reset}
                className="mt-4 mx-auto flex items-center gap-2 text-[10px] tracking-[0.3em] text-muted-foreground hover:text-primary uppercase transition-luxe"
              >
                <RefreshCw size={11} /> Zmień zdjęcie
              </button>
            )}

            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
            />
          </div>

          {/* Controls */}
          <div className="space-y-10">
            <div className="grid grid-cols-3 gap-2">
              {modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  disabled={loading}
                  className={`px-3 py-4 border text-left transition-luxe disabled:opacity-50 ${
                    mode === m.id
                      ? "border-primary bg-primary/5 shadow-gold"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <m.icon
                    size={16}
                    className={mode === m.id ? "text-primary mb-2" : "text-muted-foreground mb-2"}
                  />
                  <div className="font-display text-sm leading-tight">{m.name}</div>
                  <div className="text-[9px] tracking-[0.15em] uppercase text-muted-foreground mt-1">
                    {m.desc}
                  </div>
                </button>
              ))}
            </div>

            {mode === "preset" && (
            <div>
              <div className="flex items-center gap-3 mb-6">
                <Sparkles size={14} className="text-primary" />
                <span className="text-xs tracking-[0.3em] text-muted-foreground uppercase">
                  Wybierz styl
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {styles.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setActive(s)}
                    disabled={loading}
                    className={`group relative aspect-square overflow-hidden border transition-luxe disabled:opacity-50 ${
                      active.id === s.id
                        ? "border-primary shadow-gold"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    <img src={s.img} alt={s.name} className="w-full h-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
                      <span className="font-display text-lg">{s.name}</span>
                      {active.id === s.id && (
                        <span className="w-6 h-6 rounded-full bg-gradient-gold flex items-center justify-center">
                          <Check size={12} className="text-primary-foreground" />
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            )}

            {mode === "custom" && (
            <div>
              <div className="text-xs tracking-[0.3em] text-muted-foreground uppercase mb-4">
                Parametry stylizacji
              </div>
              <div className="space-y-5 p-5 border border-border bg-card">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
                      Skręt
                    </span>
                    <span className="text-[10px] text-primary">{curl}</span>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {curls.map((c) => (
                      <button
                        key={c}
                        onClick={() => setCurl(c)}
                        disabled={loading}
                        className={`py-2 text-xs border transition-luxe disabled:opacity-50 ${
                          curl === c
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:border-primary/50"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
                      Długość
                    </span>
                    <span className="text-[10px] text-primary">{lengthMm} mm</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={18}
                    step={1}
                    value={lengthMm}
                    onChange={(e) => setLengthMm(Number(e.target.value))}
                    disabled={loading}
                    className="w-full accent-primary"
                  />
                  <div className="flex justify-between text-[9px] text-muted-foreground">
                    <span>6 mm</span>
                    <span>18 mm</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
                      Grubość włókna
                    </span>
                    <span className="text-[10px] text-primary">{thickness} mm</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {thicknesses.map((t) => (
                      <button
                        key={t}
                        onClick={() => setThickness(t)}
                        disabled={loading}
                        className={`py-2 text-[10px] border transition-luxe disabled:opacity-50 ${
                          thickness === t
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:border-primary/50"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] tracking-[0.25em] text-muted-foreground uppercase mb-2">
                    Gęstość
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {densities.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => setDensity(d.id)}
                        disabled={loading}
                        className={`py-2 text-[10px] border transition-luxe disabled:opacity-50 ${
                          density === d.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:border-primary/50"
                        }`}
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            )}

            {mode === "reference" && (
            <div>
              <div className="text-xs tracking-[0.3em] text-muted-foreground uppercase mb-4">
                Inspiracja rzęs (np. z Pinteresta)
              </div>
              {referenceImage ? (
                <div className="relative border border-primary/40 overflow-hidden group">
                  <img
                    src={referenceImage}
                    alt="Inspiracja rzęs"
                    className="w-full h-32 object-contain bg-background"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/90 to-transparent" />
                  <span className="absolute bottom-2 left-3 text-[10px] tracking-[0.25em] uppercase text-primary">
                    AI skopiuje te rzęsy
                  </span>
                  <button
                    onClick={() => setReferenceImage(null)}
                    disabled={loading}
                    className="absolute top-2 right-2 w-7 h-7 bg-background/80 border border-border flex items-center justify-center hover:border-destructive hover:text-destructive transition-luxe"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => refInputRef.current?.click()}
                  disabled={loading}
                  className="w-full px-4 py-4 border border-dashed border-primary/40 text-[10px] tracking-[0.25em] uppercase text-muted-foreground flex items-center justify-center gap-2 hover:bg-primary/5 hover:text-primary transition-luxe disabled:opacity-50"
                >
                  <ImagePlus size={14} /> Wgraj zdjęcie rzęs jako wzór
                </button>
              )}
              <input
                ref={refInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => e.target.files?.[0] && onReferenceUpload(e.target.files[0])}
              />
            </div>
            )}

            <div>
              <div className="text-xs tracking-[0.3em] text-muted-foreground uppercase mb-4">Silnik AI</div>
              <div className="grid grid-cols-3 gap-2">
                {engines.map((en) => (
                  <button
                    key={en.id}
                    onClick={() => setEngine(en.id)}
                    disabled={loading}
                    className={`px-3 py-3 border text-left transition-luxe disabled:opacity-50 ${
                      engine === en.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
                    }`}
                  >
                    <div className="font-display text-base">{en.name}</div>
                    <div className="text-[10px] text-muted-foreground">{en.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4 border border-border bg-card">
              <div className="text-sm">
                {credits === null ? (
                  <span className="text-muted-foreground">Zaloguj się — nowe konto ma 3 darmowe wizualizacje.</span>
                ) : (
                  <span>Pozostałe wizualizacje: <span className="text-primary font-medium">{credits}</span></span>
                )}
              </div>
              {credits !== null && (
                <button
                  onClick={buyPack}
                  disabled={buying}
                  className="px-4 py-2 border border-primary/40 text-[10px] tracking-[0.2em] uppercase hover:bg-primary/5 transition-luxe disabled:opacity-50 flex items-center gap-2"
                >
                  {buying && <Loader2 size={12} className="animate-spin" />} Kup {AI_PACK.label} · {AI_PACK.price}
                </button>
              )}
            </div>

            {decision !== "approved" && (
              <div className="space-y-3">
                <button
                  onClick={() => generate()}
                  disabled={loading || !sourceImage || credits === 0}
                  className="w-full px-6 py-4 bg-gradient-gold text-primary-foreground text-xs tracking-[0.25em] uppercase font-medium flex items-center justify-center gap-3 hover:shadow-glow transition-luxe disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Generowanie...
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} /> {resultImage ? "Wygeneruj ponownie" : "Wygeneruj try-on AI"}
                    </>
                  )}
                </button>
                <button
                  onClick={() => inputRef.current?.click()}
                  disabled={loading}
                  className="w-full px-6 py-4 border border-primary/40 text-foreground text-xs tracking-[0.25em] uppercase flex items-center justify-center gap-3 hover:bg-primary/5 transition-luxe disabled:opacity-50"
                >
                  <Upload size={16} />
                  {sourceImage ? "Wgraj inne zdjęcie" : "Wgraj swoje zdjęcie"}
                </button>
              </div>
            )}

            {resultImage && decision === "pending" && !loading && (
              <div className="space-y-4 p-5 border border-primary/30 bg-primary/5">
                <div className="text-[10px] tracking-[0.3em] uppercase text-primary text-center">
                  Podoba Ci się efekt?
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={reject}
                    className="px-4 py-3 border border-border text-foreground text-[11px] tracking-[0.25em] uppercase flex items-center justify-center gap-2 hover:border-destructive hover:text-destructive transition-luxe"
                  >
                    <X size={14} /> Odrzuć
                  </button>
                  <button
                    onClick={approve}
                    className="px-4 py-3 bg-gradient-gold text-primary-foreground text-[11px] tracking-[0.25em] uppercase font-medium flex items-center justify-center gap-2 hover:shadow-glow transition-luxe"
                  >
                    <Check size={14} /> Zatwierdź
                  </button>
                </div>
              </div>
            )}

            {decision === "rejected" && !loading && (
              <div className="space-y-4 p-5 border border-primary/30 bg-card">
                <div className="text-[10px] tracking-[0.3em] uppercase text-primary text-center">
                  Może któraś z tych?
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => generate(s)}
                      className="group relative aspect-square overflow-hidden border border-border hover:border-primary transition-luxe"
                    >
                      <img src={s.img} alt={s.name} className="w-full h-full object-cover" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-background/95 via-background/30 to-transparent" />
                      <span className="absolute bottom-2 left-2 right-2 font-display text-sm">
                        {s.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {decision === "approved" && (
              <div className="p-5 border border-primary/40 bg-primary/5 text-center space-y-3">
                <div className="text-[10px] tracking-[0.3em] uppercase text-primary">
                  Stylizacja zatwierdzona
                </div>
                <div className="font-display text-2xl text-gold">{resultStyle?.name}</div>
                <button
                  onClick={() => { setDecision("pending"); clearSalonMatches(); }}
                  className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground hover:text-primary transition-luxe"
                >
                  ← Wróć do wyboru
                </button>
              </div>
            )}

            <div className="hairline" />

            <p className="text-xs text-muted-foreground font-light leading-relaxed">
              ✦ Najlepsze efekty: zdjęcie en face, dobre oświetlenie, oczy szeroko otwarte.
              Możesz też wkleić inspirację z Pinterest jako zdjęcie referencyjne.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
