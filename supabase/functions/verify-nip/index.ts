import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { nipVerifyMode, parseRegistryResponse, registryUnavailable, validNip } from "./nip.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export { validNip };

const REGISTRY_TIMEOUT_MS = 8000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const mode = nipVerifyMode(Deno.env.get("NIP_VERIFY_MODE"));
  try {
    const body = await req.json().catch(() => ({}));
    const nip = String(body?.nip ?? "").replace(/\D/g, "");
    if (!validNip(nip)) return json({ exists: false, error: "Nieprawidłowy numer NIP (błędna suma kontrolna)" });
    if (mode === "offline") return json({ exists: true, source: "checksum" });

    const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }); // YYYY-MM-DD
    let result;
    try {
      const r = await fetch(`https://wl-api.mf.gov.pl/api/search/nip/${nip}?date=${date}`, {
        signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
        headers: { Accept: "application/json" },
      });
      result = parseRegistryResponse(r.status, await r.json().catch(() => null));
      if (!result) console.error("verify-nip: wykaz MF odpowiedział", r.status);
    } catch (e) {
      console.error("verify-nip: brak połączenia z wykazem MF", e instanceof Error ? e.message : e);
    }
    return json(result ?? registryUnavailable(mode));
  } catch (e) {
    console.error(e);
    return json({ exists: false, error: "Nie udało się sprawdzić NIP, spróbuj ponownie" }, 500);
  }
});
