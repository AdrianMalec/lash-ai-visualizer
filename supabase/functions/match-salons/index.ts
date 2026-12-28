import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import {
  CURLS, DENSITIES, LASH_STYLES, LENGTHS, LENGTH_PEAKS, TEXTURES,
  combinedScore, eligibleSalons, portfolioPath, profileSimilarity, rankMatches, shortlist, storageOrigins,
  type LashProfile, type PortfolioCandidate, type PhotoScore,
} from "./matching.ts";
import {
  DEFAULT_MATCH_MODEL, GeminiError, LASH_PROFILE_PROMPT, LASH_SIMILARITY_SCHEMA, VISUAL_COMPARE_PROMPT,
  dataUrlToInline, fetchImageInline, generateJson, lashProfileSchema, type GeminiPart, type InlineImage,
} from "./gemini.ts";

// Ile zdjęć (najbardziej podobnych cechami) trafia do porównania wizualnego w jednym zapytaniu.
const VISUAL_CANDIDATES = 12;
const PROFILE_BATCH = 10;
const PARALLEL_CALLS = 3;

const PROFILE_SCHEMA = lashProfileSchema({ styles: LASH_STYLES, peaks: LENGTH_PEAKS, lengths: LENGTHS, densities: DENSITIES, curls: CURLS, textures: TEXTURES });
const profileSchema = z.object({
  image_id: z.string(),
  lashes_visible: z.boolean(),
  style: z.enum(LASH_STYLES), length_peak: z.enum(LENGTH_PEAKS), length: z.enum(LENGTHS),
  density: z.enum(DENSITIES), curl: z.enum(CURLS), texture: z.enum(TEXTURES),
});
const profilesSchema = z.object({ profiles: z.array(profileSchema) });

/** Jedna ponowna próba przy chwilowym błędzie Gemini (5xx) albo odpowiedzi niezgodnej ze schematem. */
async function retryOnce<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof GeminiError && error.httpStatus < 500) throw error;
    return await fn();
  }
}

/** Wykonuje zadania z ograniczoną liczbą równoległych wywołań. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

const chunks = <T>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));

async function describeLashes(apiKey: string, model: string, images: Array<{ id: string; image: InlineImage }>, signal: AbortSignal) {
  // Krótkie etykiety (I1, I2, …) zamiast UUID – model nie myli się przy ich przepisywaniu.
  const label = (i: number) => `I${i + 1}`;
  const parts: GeminiPart[] = [{ text: `${LASH_PROFILE_PROMPT} ${images.map((_, i) => label(i)).join(", ")}` }];
  images.forEach((img, i) => parts.push({ text: `image_id=${label(i)}` }, { inlineData: img.image }));
  const out = await retryOnce(async () => profilesSchema.parse(JSON.parse(await generateJson(apiKey, model, parts, PROFILE_SCHEMA, signal))));
  const byId = new Map<string, LashProfile>();
  for (const { image_id, ...profile } of out.profiles) {
    const index = images.findIndex((_, i) => label(i) === image_id.trim());
    if (index >= 0) byId.set(images[index].id, profile);
  }
  return byId;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const bodySchema = z.object({
  image: z.string().max(12 * 1024 * 1024).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  style: z.string().max(100).optional(),
});
const resultSchema = z.object({
  target_visible: z.boolean(),
  scores: z.array(z.object({
    photo_id: z.string().max(100), score: z.number().min(0).max(100),
    reason: z.string().max(500), visible_lashes: z.boolean(),
  })),
});

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Niedozwolona metoda" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    const model = Deno.env.get("GEMINI_MATCH_MODEL") ?? DEFAULT_MATCH_MODEL;
    if (!url || !key || !geminiKey) return json({ error: "Usługa dopasowania jest niedostępna" }, 500);
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Zaloguj się, aby dopasować salon" }, 401);
    const db = createClient(url, key);
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "Zaloguj się, aby dopasować salon" }, 401);
    const { data: profile, error: profileError } = await db.from("profiles").select("status").eq("id", auth.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (profile?.status !== "approved") return json({ error: "Konto wymaga akceptacji administratora" }, 403);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Prześlij poprawne zdjęcie wizualizacji PNG, JPG lub WebP (maks. 8 MB)" }, 400);
    const { image } = parsed.data;
    const target = dataUrlToInline(image);
    if (!target) return json({ error: "Prześlij poprawne zdjęcie wizualizacji PNG, JPG lub WebP (maks. 8 MB)" }, 400);

    const { data: rawSalons, error: salonsError } = await db.from("salons").select("id,name,stylist,city,price,owner_id").not("owner_id", "is", null);
    if (salonsError) throw salonsError;
    const owners = [...new Set((rawSalons ?? []).map(s => s.owner_id).filter((id): id is string => typeof id === "string"))];
    if (!owners.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos: 0, emptyReason: "no_portfolio" });
    const { data: profiles, error: profilesError } = await db.from("profiles").select("id,status,account_type").in("id", owners);
    if (profilesError) throw profilesError;
    const salons = eligibleSalons(rawSalons ?? [], profiles ?? []);
    if (!salons.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos: 0, emptyReason: "no_portfolio" });

    const photos: PortfolioCandidate[] = [];
    // Read every page: no style-name prefilter or hidden subset can bias the visual ranking.
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await db.from("salon_photos").select("id,salon_id,url,caption,style_slug,custom_style")
        .in("salon_id", salons.map(s => s.id)).order("id").range(offset, offset + 999);
      if (error) throw error;
      photos.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    if (!photos.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos: 0, emptyReason: "no_portfolio" });
    const origins = storageOrigins(url, Deno.env.get("PUBLIC_SUPABASE_URL"));
    let skippedPhotos = 0;
    const paths = new Map<string, string>();
    for (const photo of photos) {
      const owner = salons.find(s => s.id === photo.salon_id)?.owner_id;
      const path = owner ? portfolioPath(photo.url, origins, owner) : null;
      if (path) paths.set(photo.id, path); else skippedPhotos++;
    }
    const readable = photos.filter(p => paths.has(p.id));
    if (!readable.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos, emptyReason: "unreadable_portfolio" });

    // Zdjęcia portfolio są pobierane po stronie funkcji (podpisany URL) i wysyłane do Gemini jako inlineData.
    const images = new Map<string, InlineImage | null>();
    const signedUrls = new Map<string, string>();
    const loadImage = async (photo: PortfolioCandidate) => {
      if (images.has(photo.id)) return images.get(photo.id) ?? null;
      const signed = await db.storage.from("salon-media").createSignedUrl(paths.get(photo.id)!, 3600);
      const inline = signed.data?.signedUrl ? await fetchImageInline(signed.data.signedUrl, req.signal).catch(() => null) : null;
      if (signed.data?.signedUrl) signedUrls.set(photo.id, signed.data.signedUrl);
      images.set(photo.id, inline);
      return inline;
    };

    // 1) Profil rzęs wizualizacji i (z cache) profile zdjęć portfolio.
    const targetProfileTask = describeLashes(geminiKey, model, [{ id: "target", image: target }], req.signal);
    const { data: cached, error: cacheError } = await db.from("salon_photo_lash_profiles").select("photo_id,url,model,profile")
      .in("photo_id", readable.map(p => p.id));
    if (cacheError) throw cacheError;
    const lashProfiles = new Map<string, LashProfile>();
    for (const row of cached ?? []) {
      const photo = readable.find(p => p.id === row.photo_id);
      const parsedProfile = profileSchema.omit({ image_id: true }).safeParse(row.profile);
      if (photo && row.url === photo.url && row.model === model && parsedProfile.success) lashProfiles.set(row.photo_id, parsedProfile.data);
    }
    const missing = readable.filter(p => !lashProfiles.has(p.id));
    await pool(chunks(missing, PROFILE_BATCH), PARALLEL_CALLS, async batch => {
      const loaded = (await Promise.all(batch.map(async p => ({ id: p.id, image: await loadImage(p) }))))
        .filter((x): x is { id: string; image: InlineImage } => !!x.image);
      if (!loaded.length) return;
      const described = await describeLashes(geminiKey, model, loaded, req.signal);
      const rows = [...described].map(([photoId, profile]) => ({ photo_id: photoId, url: readable.find(p => p.id === photoId)!.url, model, profile }));
      for (const [photoId, profile] of described) lashProfiles.set(photoId, profile);
      if (rows.length) {
        const { error } = await db.from("salon_photo_lash_profiles").upsert(rows);
        if (error) console.error("Lash profile cache write failed");
      }
    });
    const targetProfile = (await targetProfileTask).get("target");
    if (!targetProfile?.lashes_visible) return json({ matches: [], analyzedPhotos: 0, skippedPhotos, emptyReason: "target_not_visible" });

    // 2) Zgodność cech wybiera kandydatów do porównania wizualnego.
    const profiled = readable.filter(p => lashProfiles.get(p.id)?.lashes_visible);
    skippedPhotos += readable.length - profiled.length;
    if (!profiled.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos, emptyReason: "unreadable_portfolio" });
    const attr = new Map(profiled.map(p => [p.id, profileSimilarity(targetProfile, lashProfiles.get(p.id)!)]));
    const candidates: PortfolioCandidate[] = [];
    for (const p of shortlist(profiled, attr, VISUAL_CANDIDATES)) if (await loadImage(p)) candidates.push(p);
    if (!candidates.length) return json({ matches: [], analyzedPhotos: 0, skippedPhotos, emptyReason: "unreadable_portfolio" });

    // 3) Porównanie wizualne wszystkich kandydatów w jednym zapytaniu (spójna skala ocen).
    const label = (i: number) => `P${i + 1}`;
    const parts: GeminiPart[] = [
      { text: `${VISUAL_COMPARE_PROMPT} ${candidates.map((_, i) => label(i)).join(", ")}. TARGET:` },
      { inlineData: target },
      ...candidates.flatMap((p, i): GeminiPart[] => [{ text: `PORTFOLIO photo_id=${label(i)}` }, { inlineData: images.get(p.id)! }]),
    ];
    const toPhoto = new Map(candidates.map((p, i) => [label(i), p.id]));
    const result = await retryOnce(async () => {
      const r = resultSchema.parse(JSON.parse(await generateJson(geminiKey, model, parts, LASH_SIMILARITY_SCHEMA, req.signal)));
      const covered = new Set(r.scores.map(s => toPhoto.get(s.photo_id.trim())).filter(Boolean));
      // Brak pojedynczych ocen jest tolerowany (zdjęcie dostaje 0), ale nie brak większości.
      if (r.target_visible && covered.size < Math.ceil(candidates.length / 2)) throw new Error("Invalid photo comparison response");
      return r;
    });
    if (!result.target_visible) return json({ matches: [], analyzedPhotos: candidates.length, skippedPhotos, emptyReason: "target_not_visible" });
    const visual = new Map<string, z.infer<typeof resultSchema>["scores"][number]>();
    for (const sc of result.scores) {
      const id = toPhoto.get(sc.photo_id.trim());
      if (id && !visual.has(id)) visual.set(id, { ...sc, photo_id: id });
    }

    const scores: PhotoScore[] = candidates.filter(p => visual.has(p.id)).map(p => {
      const v = visual.get(p.id)!;
      const tagMatches = !!p.style_slug && p.style_slug === targetProfile.style && lashProfiles.get(p.id)?.style === p.style_slug;
      return { photo_id: p.id, score: v.visible_lashes ? combinedScore(v.score, attr.get(p.id) ?? 0, tagMatches) : 0, reason: v.reason, visible_lashes: v.visible_lashes };
    });
    const usable = candidates.map(p => ({ ...p, url: signedUrls.get(p.id) ?? p.url }));
    const matches = rankMatches(salons, usable, scores);
    return json({ matches, analyzedPhotos: profiled.length, skippedPhotos, emptyReason: matches.length ? null : "no_similar_work", targetStyle: targetProfile.style });
  } catch (error) {
    // Never log images, signed portfolio URLs, tokens or complete model responses.
    if (error instanceof GeminiError) {
      console.error("Portfolio comparison failed", { status: error.httpStatus });
      if (error.httpStatus === 429) return json({ error: "AI jest teraz zajęte. Spróbuj ponownie za chwilę" }, 429);
      if (error.httpStatus === 402) return json({ error: "Skończyły się środki na koncie Gemini (Google AI Studio). Doładuj je, aby dopasować salony" }, 503);
    } else console.error("Portfolio matching failed", error instanceof Error ? error.message.slice(0, 300) : "");
    return json({ error: "Nie udało się porównać portfolio. Twoja wizualizacja została zachowana — spróbuj ponownie" }, 500);
  }
});