import { describe, expect, it } from "vitest";
import { combinedScore, profileSimilarity, shortlist, type LashProfile } from "../../supabase/functions/match-salons/matching";
import { buildGenerateContentBody, lashProfileSchema } from "../../supabase/functions/match-salons/gemini";

const p = (over: Partial<LashProfile> = {}): LashProfile => ({
  lashes_visible: true, style: "classic", length_peak: "center", length: "medium",
  density: "natural", curl: "C", texture: "soft", ...over,
});

describe("profil rzęs – podobieństwo cech", () => {
  it("identyczne profile mają 100, niewidoczne rzęsy 0", () => {
    expect(profileSimilarity(p(), p())).toBe(100);
    expect(profileSimilarity(p(), p({ lashes_visible: false }))).toBe(0);
  });
  it("pokrewne style (cat eye / fox eye) są bliżej niż odległe (classic / wet)", () => {
    const cat = p({ style: "cateye", length_peak: "outer", density: "light_volume", length: "long", texture: "wispy" });
    const fox = p({ style: "fox", length_peak: "outer", density: "light_volume", length: "long", texture: "wispy" });
    const wet = p({ style: "wet", length_peak: "even", density: "volume", length: "long", texture: "spiky_wet" });
    expect(profileSimilarity(cat, fox)).toBeGreaterThan(80);
    expect(profileSimilarity(p(), wet)).toBeLessThan(40);
    expect(profileSimilarity(cat, fox)).toBeGreaterThan(profileSimilarity(cat, p()));
  });
  it("jest symetryczne", () => {
    const a = p({ style: "doll", density: "volume", curl: "D" });
    const b = p({ style: "volume", density: "mega_volume", texture: "fluffy" });
    expect(profileSimilarity(a, b)).toBe(profileSimilarity(b, a));
  });
});

describe("shortlist kandydatów do porównania wizualnego", () => {
  const photos = [
    { id: "a1", salon_id: "A" }, { id: "a2", salon_id: "A" }, { id: "a3", salon_id: "A" },
    { id: "b1", salon_id: "B" }, { id: "c1", salon_id: "C" },
  ];
  const attr = new Map([["a1", 95], ["a2", 90], ["a3", 85], ["b1", 20], ["c1", 10]]);
  it("bierze najlepsze zdjęcia, ale każdy salon ma co najmniej jedno", () => {
    expect(shortlist(photos, attr, 4).map(x => x.id)).toEqual(["a1", "a2", "b1", "c1"]);
  });
  it("nie przekracza limitu", () => {
    expect(shortlist(photos, attr, 2).map(x => x.id)).toEqual(["a1", "b1"]);
  });
});

describe("ocena końcowa", () => {
  it("łączy ocenę wizualną (60%) i zgodność cech (40%), oznaczenie stylu to mały bonus", () => {
    expect(combinedScore(90, 80, false)).toBe(86);
    expect(combinedScore(90, 80, true)).toBe(89);
    expect(combinedScore(100, 100, true)).toBe(100);
    expect(combinedScore(-5, 200, false)).toBe(40);
  });
});

describe("zapytania Gemini", () => {
  it("schemat profilu ogranicza wartości do słownika", () => {
    const schema = lashProfileSchema({ styles: ["classic"], peaks: ["center"], lengths: ["short"], densities: ["natural"], curls: ["C"], textures: ["soft"] });
    expect(schema.properties.profiles.items.properties.style).toEqual({ type: "string", enum: ["classic"] });
  });
  it("prosi o wysoką rozdzielczość obrazów (małe rzęsy na selfie)", () => {
    expect(buildGenerateContentBody([], {}).generationConfig.mediaResolution).toBe("MEDIA_RESOLUTION_HIGH");
  });
});
