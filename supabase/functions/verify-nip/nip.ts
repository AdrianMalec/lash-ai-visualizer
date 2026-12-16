// Suma kontrolna NIP: wagi 6,5,7,2,3,4,5,6,7 dla pierwszych 9 cyfr, reszta z dzielenia przez 11 = cyfra kontrolna.
export const validNip = (nip: string) => {
  if (!/^\d{10}$/.test(nip)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = w.reduce((s, x, i) => s + x * +nip[i], 0);
  return sum % 11 === +nip[9];
};

/**
 * Tryb sprawdzania NIP (zmienna NIP_VERIFY_MODE):
 * - registry – tylko wykaz podatników VAT MF; gdy rejestr nie odpowiada, rejestracja jest wstrzymana,
 * - auto     – wykaz MF, a gdy jest nieosiągalny, wystarczy poprawna suma kontrolna (domyślnie),
 * - offline  – tylko suma kontrolna, bez połączenia z MF (praca bez internetu, testy).
 */
export type NipVerifyMode = "registry" | "auto" | "offline";

export const nipVerifyMode = (value: string | undefined | null): NipVerifyMode =>
  value === "registry" || value === "offline" ? value : "auto";

export type NipResult = {
  exists: boolean;
  name?: string;
  status?: string;
  address?: string;
  /** "registry" – potwierdzony w wykazie MF, "checksum" – sprawdzona tylko suma kontrolna. */
  source?: "registry" | "checksum";
  error?: string;
};

/** Wynik, gdy wykaz MF nie odpowiedział (sieć, przekroczony czas, błąd 5xx lub limit zapytań). */
export const registryUnavailable = (mode: NipVerifyMode): NipResult =>
  mode === "registry"
    ? { exists: false, error: "Wykaz podatników VAT jest teraz niedostępny. Spróbuj ponownie za chwilę." }
    : { exists: true, source: "checksum" };

/** Interpretacja odpowiedzi API Białej Listy: https://wl-api.mf.gov.pl */
export const parseRegistryResponse = (httpStatus: number, body: unknown): NipResult | null => {
  const b = body as { result?: { subject?: { name?: string; statusVat?: string; workingAddress?: string; residenceAddress?: string } | null } } | null;
  const s = b?.result?.subject;
  if (s) return { exists: true, source: "registry", name: s.name ?? "", status: s.statusVat, address: s.workingAddress ?? s.residenceAddress ?? "" };
  // 200 z pustym subject albo 400 (np. brak podmiotu) – rejestr działa, ale firmy nie ma.
  if (httpStatus === 200 || httpStatus === 400 || httpStatus === 404) return { exists: false, error: "Nie znaleziono firmy o tym NIP w wykazie podatników VAT" };
  return null; // 429, 5xx, nieoczekiwana odpowiedź – rejestr niedostępny
};
