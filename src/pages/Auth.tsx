import { useEffect, useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { validNip } from "../../supabase/functions/verify-nip/nip";

const field = "w-full bg-background border border-border px-4 py-3 text-sm focus:border-primary outline-none";

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initial = searchParams.get("mode");
  const requestedNext = searchParams.get("next") || sessionStorage.getItem("auth-next") || "/";
  const next = requestedNext.startsWith("/bookings") && !requestedNext.startsWith("//") ? requestedNext : "/";
  const [mode, setMode] = useState<"login" | "signup" | "salon">(
    initial === "signup" ? "signup" : initial === "salon" ? "salon" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [salon, setSalon] = useState({ company_name: "", nip: "", city: "", address: "" });
  const [nipInfo, setNipInfo] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => data.session && navigate(next));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { if (s) { sessionStorage.removeItem("auth-next"); navigate(next); } });
    return () => sub.subscription.unsubscribe();
  }, [navigate, next]);

  const checkNip = async () => {
    const nip = salon.nip.replace(/\D/g, "");
    if (!validNip(nip)) {
      setNipInfo({ ok: false, text: "Nieprawidłowy numer NIP (błędna suma kontrolna)" });
      return false;
    }
    const { data, error } = await supabase.functions.invoke("verify-nip", { body: { nip } });
    if (error && !data) {
      // Funkcja nieosiągalna (lokalnie zwykle: nie działa `npm run functions:serve`).
      // W trybie deweloperskim wystarcza suma kontrolna – konto salonu i tak akceptuje administrator.
      if (import.meta.env.DEV) {
        setNipInfo({ ok: true, text: "NIP poprawny (sprawdzono tylko sumę kontrolną – funkcja verify-nip nie odpowiada)" });
        return true;
      }
      setNipInfo({ ok: false, text: "Nie udało się sprawdzić NIP, spróbuj ponownie" });
      return false;
    }
    if (!data?.exists) {
      setNipInfo({ ok: false, text: data?.error ?? "Nie udało się sprawdzić NIP" });
      return false;
    }
    if (data.source === "checksum") {
      setNipInfo({ ok: true, text: "NIP poprawny (wykaz podatników VAT niedostępny – sprawdzono sumę kontrolną)" });
      return true;
    }
    setNipInfo({ ok: true, text: `Firma znaleziona: ${data.name}` });
    if (!salon.company_name && data.name) setSalon((s) => ({ ...s, company_name: data.name }));
    return true;
  };

  const reset = async () => {
    if (!email) return toast.error("Wpisz najpierw adres e-mail");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return toast.error(error.message);
    toast.success("Wysłaliśmy link do ustawienia hasła");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        return;
      }
      if (mode === "salon" && !(await checkNip())) return;
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: mode === "salon" ? { account_type: "salon", ...salon } : { account_type: "user" },
        },
      });
      if (error) throw error;
      toast.success(mode === "salon"
        ? "Potwierdź e-mail. Konto salonu będzie aktywne po akceptacji administratora."
        : "Potwierdź e-mail – link aktywuje konto.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Błąd logowania");
    } finally {
      setLoading(false);
    }
  };

  const social = async (provider: "google" | "apple") => {
    sessionStorage.setItem("auth-next", next);
    // Supabase Auth przekierowuje do dostawcy (Google / Apple) i z powrotem na /auth,
    // gdzie onAuthStateChange przenosi zalogowaną osobę dalej.
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth` },
    });
    if (error) toast.error(error.message || "Błąd logowania");
  };

  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-md border border-border rounded-lg bg-card p-6 sm:p-10 shadow-deep">
        <Link to="/" className="block text-center font-display text-3xl tracking-wider text-gold mb-2">
          LASHIQUE
        </Link>
        <p className="text-center text-xs tracking-[0.3em] uppercase text-muted-foreground mb-8">
          {mode === "login" ? "Zaloguj się" : "Załóż konto"}
        </p>
        {mode !== "login" && (
          <p className="text-center text-[11px] text-muted-foreground -mt-4 mb-6">
            {mode === "salon"
              ? "Konto salonu jest aktywowane po akceptacji administratora."
              : "Po rejestracji potwierdź adres e-mail linkiem z wiadomości."}
          </p>
        )}

        <div className="space-y-3 mb-6">
          <Button
            onClick={() => social("google")}
            variant="outline" className="h-auto w-full px-6 py-3 border border-border hover:border-primary text-xs tracking-[0.2em] uppercase transition-luxe"
          >
            Kontynuuj z Google
          </Button>
          <Button
            onClick={() => social("apple")}
            variant="outline" className="h-auto w-full px-6 py-3 border border-border hover:border-primary text-xs tracking-[0.2em] uppercase transition-luxe"
          >
            Kontynuuj z Apple
          </Button>
        </div>

        <div className="flex items-center gap-3 my-6">
          <div className="hairline flex-1" />
          <span className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground">lub</span>
          <div className="hairline flex-1" />
        </div>

        <form onSubmit={submit} className="space-y-4">
          <input
            type="email"
            aria-label="E-mail"
            autoComplete="email"
            required
            placeholder="E-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-background border border-border px-4 py-3 text-sm focus:border-primary outline-none"
          />
          <input
            type="password"
            aria-label="Hasło"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={6}
            placeholder="Hasło"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-background border border-border px-4 py-3 text-sm focus:border-primary outline-none"
          />
          {mode === "salon" && (
            <>
              <div className="flex gap-2">
                <input required inputMode="numeric" placeholder="NIP (10 cyfr)" value={salon.nip}
                  onChange={(e) => { setSalon({ ...salon, nip: e.target.value }); setNipInfo(null); }} className={field} />
                <Button type="button" onClick={checkNip}
                  className="px-4 border border-border hover:border-primary text-[11px] tracking-[0.2em] uppercase whitespace-nowrap">
                  Sprawdź
                </Button>
              </div>
              {nipInfo && <p className={`text-xs ${nipInfo.ok ? "text-primary" : "text-destructive"}`}>{nipInfo.text}</p>}
              <input required placeholder="Nazwa salonu" value={salon.company_name}
                onChange={(e) => setSalon({ ...salon, company_name: e.target.value })} className={field} />
              <input required placeholder="Miasto" value={salon.city}
                onChange={(e) => setSalon({ ...salon, city: e.target.value })} className={field} />
              <input required placeholder="Adres salonu" value={salon.address}
                onChange={(e) => setSalon({ ...salon, address: e.target.value })} className={field} />
            </>
          )}
          <Button
            type="submit"
            disabled={loading}
            className="h-auto w-full px-6 py-4 bg-gradient-gold text-primary-foreground text-xs tracking-[0.25em] uppercase font-medium flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            {mode === "login" ? "Zaloguj" : mode === "salon" ? "Zarejestruj salon" : "Zarejestruj"}
          </Button>
        </form>

        {mode === "login" && (
          <Button onClick={reset} variant="ghost" className="mt-4 h-auto w-full whitespace-normal text-center text-xs text-muted-foreground hover:text-primary">
            Nie pamiętasz hasła / logowałeś się przez Google? Ustaw hasło
          </Button>
        )}
        <div className="mt-6 flex flex-col gap-2 text-center text-xs text-muted-foreground">
          {mode !== "login" && <Button variant="ghost" onClick={() => setMode("login")} className="hover:text-primary">Masz konto? Zaloguj się</Button>}
          {mode !== "signup" && <Button variant="ghost" onClick={() => setMode("signup")} className="hover:text-primary">Załóż konto klientki</Button>}
          {mode !== "salon" && <Button variant="ghost" onClick={() => setMode("salon")} className="hover:text-primary">Zarejestruj salon (wymagany NIP)</Button>}
        </div>
      </div>
    </main>
  );
};

export default Auth;
