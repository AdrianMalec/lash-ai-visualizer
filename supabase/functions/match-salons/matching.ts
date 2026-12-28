export type PortfolioCandidate = {
  id: string;
  salon_id: string;
  url: string;
  caption: string;
  style_slug: string | null;
  custom_style: string;
};

export type PhotoScore = { photo_id: string; score: number; reason: string; visible_lashes: boolean };
export type RealSalon = { id: string; name: string; stylist: string; city: string; price: string; owner_id: string | null };
export type OwnerProfile = { id: string; status: string; account_type: string };
export type MatchedPhoto = PortfolioCandidate & { score: number; reason: string };
export type SalonMatch = RealSalon & { match: number; reason: string; photos: MatchedPhoto[] };

export function eligibleSalons(salons: RealSalon[], profiles: OwnerProfile[]) {
  const approved = new Set(profiles.filter(p => p.status === "approved" && p.account_type === "salon").map(p => p.id));
  return salons.filter(s => s.owner_id !== null && approved.has(s.owner_id));
}

// Only actual photographed work can be evidence. Ratings and legacy portfolio scores are never inputs.
export function rankMatches(salons: RealSalon[], photos: PortfolioCandidate[], scores: PhotoScore[]): SalonMatch[] {
  const byPhoto = new Map<string, PhotoScore>();
  for (const score of scores) {
    if (score.visible_lashes && Number.isFinite(score.score) && score.score >= 70 && score.score <= 100) {
      byPhoto.set(score.photo_id, score);
    }
  }
  return salons.flatMap(salon => {
    const evidence = photos.filter(p => p.salon_id === salon.id && byPhoto.has(p.id)).map(p => {
      const score = byPhoto.get(p.id);
      return { ...p, score: score?.score ?? 0, reason: score?.reason ?? "" };
    }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const best = evidence[0];
    return best ? [{ ...salon, match: best.score, reason: best.reason, photos: evidence }] : [];
  }).sort((a, b) => b.match - a.match || a.id.localeCompare(b.id)).slice(0, 3);
}

/**
 * Adresy, pod którymi Storage tego projektu może występować w zapisanych URL-ach zdjęć.
 * W lokalnym Supabase funkcje widzą API jako http://kong:8000, a przeglądarka zapisuje
 * adresy http://127.0.0.1:54321 – oba wskazują na tę samą instancję.
 */
export function storageOrigins(supabaseUrl: string, publicUrl?: string | null): string[] {
  const origins = [supabaseUrl];
  if (publicUrl) origins.push(publicUrl);
  try {
    if (new URL(supabaseUrl).hostname === "kong") origins.push("http://127.0.0.1:54321", "http://localhost:54321");
  } catch { /* nieprawidłowy adres – zostaje tylko supabaseUrl */ }
  return origins;
}

export function portfolioPath(url: string, baseUrl: string | string[], ownerId: string): string | null {
  try {
    const parsed = new URL(url);
    const allowed = (Array.isArray(baseUrl) ? baseUrl : [baseUrl]).map(u => { try { return new URL(u).origin; } catch { return null; } });
    if (!allowed.includes(parsed.origin)) return null;
    const prefix = /^\/storage\/v1\/object\/(?:sign|public|authenticated)\/salon-media\//;
    if (!prefix.test(parsed.pathname)) return null;
    const path = decodeURIComponent(parsed.pathname.replace(prefix, ""));
    if (!path.startsWith(`${ownerId}/`) || path.split("/").some(p => p === "." || p === "..")) return null;
    return path;
  } catch { return null; }
}
/* ---------------- Profil rzęs (atrybuty) ----------------
 * Gemini opisuje rzęsy na każdym zdjęciu stałym zestawem cech. Profile zdjęć portfolio są
 * zapisywane w bazie (cache), a profil wizualizacji powstaje przy każdym dopasowaniu.
 * Podobieństwo cech wybiera kandydatów do porównania wizualnego i stanowi część oceny końcowej.
 */
export const LASH_STYLES = ["classic", "volume", "cateye", "doll", "fox", "wet", "other"] as const;
export const LENGTH_PEAKS = ["inner", "center", "outer", "even"] as const;
export const LENGTHS = ["short", "medium", "long", "extra_long"] as const;
export const DENSITIES = ["natural", "light_volume", "volume", "mega_volume"] as const;
export const CURLS = ["J", "B", "C", "CC", "D", "L"] as const;
export const TEXTURES = ["soft", "fluffy", "spiky_wet", "wispy"] as const;

export type LashProfile = {
  lashes_visible: boolean;
  style: (typeof LASH_STYLES)[number];
  length_peak: (typeof LENGTH_PEAKS)[number];
  length: (typeof LENGTHS)[number];
  density: (typeof DENSITIES)[number];
  curl: (typeof CURLS)[number];
  texture: (typeof TEXTURES)[number];
};

// Pokrewne efekty (np. cat eye i fox eye mają najdłuższe rzęsy w zewnętrznym kąciku).
const RELATED_STYLES: Record<string, number> = {
  "cateye|fox": 0.65, "volume|wet": 0.35, "classic|doll": 0.4, "doll|volume": 0.35,
  "cateye|volume": 0.25, "fox|volume": 0.2, "cateye|wet": 0.25, "classic|cateye": 0.2,
};

const styleSimilarity = (a: string, b: string) => {
  if (a === b) return a === "other" ? 0.5 : 1;
  return RELATED_STYLES[[a, b].sort().join("|")] ?? 0;
};

const ordinal = <T extends readonly string[]>(scale: T, a: T[number], b: T[number]) => {
  const ia = scale.indexOf(a), ib = scale.indexOf(b);
  if (ia < 0 || ib < 0) return 0;
  return 1 - Math.abs(ia - ib) / (scale.length - 1);
};

const peakSimilarity = (a: string, b: string) => {
  if (a === b) return 1;
  if (a === "even" || b === "even") return 0.4;
  if (a === "center" || b === "center") return 0.3; // center vs inner/outer
  return 0; // inner vs outer
};

const textureSimilarity = (a: string, b: string) => {
  if (a === b) return 1;
  const pair = [a, b].sort().join("|");
  return pair === "fluffy|soft" ? 0.6 : pair === "spiky_wet|wispy" ? 0.5 : pair === "fluffy|wispy" ? 0.4 : 0.1;
};

/** Podobieństwo dwóch profili rzęs w skali 0–100 (deterministyczne, bez AI). */
export function profileSimilarity(a: LashProfile, b: LashProfile): number {
  if (!a.lashes_visible || !b.lashes_visible) return 0;
  const parts: Array<[number, number]> = [
    [0.32, styleSimilarity(a.style, b.style)],
    [0.2, peakSimilarity(a.length_peak, b.length_peak)],
    [0.2, ordinal(DENSITIES, a.density, b.density)],
    [0.1, ordinal(LENGTHS, a.length, b.length)],
    [0.06, ordinal(CURLS, a.curl, b.curl)],
    [0.12, textureSimilarity(a.texture, b.texture)],
  ];
  return Math.round(100 * parts.reduce((sum, [w, v]) => sum + w * v, 0));
}

/** Kandydaci do porównania wizualnego: najbardziej podobne profile, z co najmniej jednym zdjęciem z każdego salonu. */
export function shortlist<T extends { id: string; salon_id: string }>(
  photos: T[], attr: Map<string, number>, limit: number,
): T[] {
  const sorted = [...photos].sort((a, b) => (attr.get(b.id) ?? 0) - (attr.get(a.id) ?? 0) || a.id.localeCompare(b.id));
  const picked: T[] = [];
  const seen = new Set<string>();
  for (const p of sorted) if (!seen.has(p.salon_id)) { seen.add(p.salon_id); picked.push(p); }
  const bestPerSalon = picked.slice(0, limit);
  const chosen = new Set(bestPerSalon.map(p => p.id));
  for (const p of sorted) {
    if (chosen.size >= limit) break;
    chosen.add(p.id);
  }
  return sorted.filter(p => chosen.has(p.id));
}

/**
 * Ocena końcowa zdjęcia: porównanie wizualne (Gemini, 60%) i zgodność cech (40%).
 * Oznaczenie stylu nadane przez salon jest tylko sygnałem pomocniczym: +3, gdy zgadza się
 * z rozpoznanym stylem wizualizacji i z cechami samego zdjęcia.
 */
export function combinedScore(visual: number, attribute: number, tagMatches: boolean): number {
  const v = Math.max(0, Math.min(100, visual));
  const a = Math.max(0, Math.min(100, attribute));
  return Math.min(100, Math.round(0.6 * v + 0.4 * a + (tagMatches ? 3 : 0)));
}
