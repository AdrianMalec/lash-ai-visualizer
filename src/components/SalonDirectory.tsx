import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type DirectorySalon = { id: string; name: string; city: string; image_url: string | null; stylist: string; price?: string; photos: { id: string; url: string; caption: string }[] };

// Lista wszystkich zaakceptowanych salonów z kilkoma zdjęciami portfolio – widoczna na stronie
// głównej, zanim klientka zatwierdzi wizualizację i dostanie dopasowanie AI.
export const SalonDirectory = () => {
  const [salons, setSalons] = useState<DirectorySalon[] | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: list } = await supabase.rpc("booking_salons");
      const ids = (list ?? []).map((s) => s.id);
      if (!ids.length) { if (active) setSalons([]); return; }
      const [{ data: details }, { data: photos }] = await Promise.all([
        supabase.from("salons").select("id,price").in("id", ids),
        supabase.from("salon_photos").select("id,salon_id,url,caption").in("salon_id", ids).order("created_at", { ascending: true }),
      ]);
      if (!active) return;
      setSalons((list ?? []).map((s) => ({
        ...s,
        price: details?.find((d) => d.id === s.id)?.price,
        photos: (photos ?? []).filter((p) => p.salon_id === s.id).slice(0, 3),
      })));
    })();
    return () => { active = false; };
  }, []);

  if (!salons?.length) return null;
  return (
    <div className="mt-14">
      <p className="text-center text-xs tracking-[0.3em] uppercase text-muted-foreground mb-8">Salony w aplikacji ({salons.length})</p>
      <div className="grid md:grid-cols-2 gap-6">
        {salons.map((s) => (
          <article key={s.id} className="bg-card border border-border overflow-hidden flex flex-col">
            <div className="grid grid-cols-3 gap-px bg-border">
              {(s.photos.length ? s.photos : s.image_url ? [{ id: "cover", url: s.image_url, caption: s.name }] : []).map((p) => (
                <div key={p.id} className={`aspect-square overflow-hidden bg-background ${s.photos.length ? "" : "col-span-3 aspect-[3/1]"}`}>
                  <img src={p.url} alt={p.caption || s.name} loading="lazy" className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
            <div className="p-5 flex-1 flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-3xl break-words">{s.name}</h3>
                {s.price && <span className="text-gold font-display text-lg shrink-0">{s.price}</span>}
              </div>
              <p className="text-sm text-muted-foreground flex items-center gap-2 mt-2"><MapPin size={14} className="text-primary" />{s.city || "Miasto niepodane"}{s.stylist && ` · ${s.stylist}`}</p>
              <div className="grid grid-cols-2 gap-2 mt-5">
                <Button asChild variant="outline"><Link to={`/salon/${s.id}`}>Zobacz salon</Link></Button>
                <Button asChild><Link to={`/bookings?salon=${s.id}`}>Umów wizytę</Link></Button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
