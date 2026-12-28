import { useState, useEffect } from "react";
import { Menu, X, ArrowUpRight, LogOut } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useIsSalon } from "@/lib/data";
import { Button } from "@/components/ui/button";

const links = [
  { id: "hero", label: "Start" },
  { id: "scanner", label: "Przymierz rzęsy" },
  { id: "gallery", label: "Inspiracje" },
  { id: "salons", label: "Salony" },
];

export const Navbar = () => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const isAdmin = useIsAdmin();
  const isSalon = useIsSalon();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setEmail(s?.user?.email ?? null); setOpen(false); });
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    setOpen(false);
  };

  const accountLinks = (
    <>
      {email ? (
        <>
          <Button asChild variant="ghost" size="sm"><Link to="/bookings?view=mine">Moje wizyty</Link></Button>
          <Button asChild variant="ghost" size="sm"><Link to="/visualizations">Wizualizacje</Link></Button>
          <Button variant="ghost" size="sm" title={email} onClick={() => supabase.auth.signOut()}><LogOut />Wyloguj</Button>
        </>
      ) : (
        <>
          <Button asChild variant="ghost" size="sm"><Link to="/auth">Zaloguj</Link></Button>
          <Button asChild variant="outline" size="sm"><Link to="/auth?mode=signup">Zarejestruj się</Link></Button>
        </>
      )}
    </>
  );

  return (
    <header className="fixed top-0 inset-x-0 z-50 border-b border-border bg-background/95 backdrop-blur-xl">
      <nav className="container flex h-20 items-center justify-between gap-4" aria-label="Nawigacja główna">
        <Button variant="ghost" onClick={() => scrollTo("hero")} className="h-auto shrink-0 p-0 hover:bg-transparent" aria-label="LASHIQUE — strona główna">
          <span className="font-display text-3xl text-primary">LASHIQUE<span className="ml-1 text-accent">.</span></span>
        </Button>
        <div className="hidden lg:flex items-center gap-1">
          {links.map((l) => <Button key={l.id} variant="ghost" size="sm" onClick={() => scrollTo(l.id)} className="text-muted-foreground">{l.label}</Button>)}
        </div>
        <div className="hidden md:flex items-center gap-2">{accountLinks}<Button asChild size="sm"><Link to="/bookings">Umów wizytę<ArrowUpRight /></Link></Button></div>
        <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" onClick={() => setOpen(!open)} aria-label={open ? "Zamknij menu" : "Otwórz menu"} aria-expanded={open} aria-controls="mobile-navigation">
          {open ? <X /> : <Menu />}
        </Button>
      </nav>
      <div className="container flex items-center justify-between gap-1 border-t border-border/60 py-2 md:hidden">{accountLinks}<Button asChild size="sm" className="px-2"><Link to="/bookings">Umów wizytę</Link></Button></div>
      {open && (
        <nav id="mobile-navigation" aria-label="Menu dodatkowe" className="border-t border-border bg-background max-h-[65svh] overflow-y-auto">
          <div className="container grid gap-2 py-5">
            <div className="grid gap-1 lg:hidden">{links.map((l) => <Button key={l.id} variant="ghost" onClick={() => scrollTo(l.id)} className="justify-start">{l.label}</Button>)}</div>
            {(isSalon || isAdmin) && <div className="border-t border-border pt-3 flex flex-wrap gap-2">
              {isSalon && <Button asChild variant="outline"><Link to="/salon" onClick={() => setOpen(false)}>Mój salon</Link></Button>}
              {isAdmin && <Button asChild variant="outline"><Link to="/admin" onClick={() => setOpen(false)}>Admin</Link></Button>}
            </div>}
          </div>
        </nav>
      )}
      {(isSalon || isAdmin) && <div className="hidden lg:flex absolute right-8 top-full border border-border bg-background px-2 py-1 gap-2">
        {isSalon && <Button asChild variant="ghost" size="sm"><Link to="/salon">Mój salon</Link></Button>}
        {isAdmin && <Button asChild variant="ghost" size="sm"><Link to="/admin">Admin</Link></Button>}
      </div>}
    </header>
  );
};
