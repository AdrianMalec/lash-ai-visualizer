import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { describeGoogleError } from "./google-errors.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const REALISM = `
STRICT LOCAL EDIT — THIS IS A PHOTO RETOUCH, NOT A NEW IMAGE.
The ONLY pixels you may change are the eyelashes growing from the upper eyelid margin (and, only if needed, a few tiny lower lashes). Everything else must stay pixel-identical to the input photo.

DO NOT CHANGE (absolutely forbidden):
- face shape, jaw, nose, lips, mouth, cheeks, chin, ears, forehead
- skin tone, skin texture, pores, freckles, moles, wrinkles, blemishes — no smoothing, no beautify filter
- eye shape, eyelid shape, eye size, iris color, pupils, eye whites, catchlights, eye direction
- eyebrows, eyeshadow, eyeliner, makeup, hair, hairline, accessories, clothing
- background, framing, crop, resolution, camera angle, perspective, head pose, expression
- lighting, white balance, color grading, contrast, sharpness, noise/grain
Do not re-render or regenerate the face. Do not make the person look younger, slimmer or more attractive. Same person, same photo — only the lashes are new.

LASH REALISM:
Individual fibers with natural taper, rooted exactly on the lash line, following the eyelid curvature, slight natural variation in length and direction, subtle micro-shadow on the lid. Lighting and focus of the lashes must match the photo. No painted, sticker, CGI or cartoon look, no mascara clumps, no perfect symmetry.

FRAMING: output the whole input canvas edge to edge — same framing, no zoom, no crop, no added or removed borders. If the photo has soft blurred padding at its edges, keep that padding unchanged.

Return the full original photo with only the lashes edited.`;

const STYLE_PROMPTS: Record<string, string> = {
  classic:
    "Apply CLASSIC 1:1 eyelash extensions: one fiber per natural lash, evenly spaced, soft natural density, subtle feminine enhancement.",
  volume:
    "Apply MEGA VOLUME Russian eyelash extensions: dense fluffy 5D-8D handmade fans of ultra-fine fibers, dark black, dramatic wide-open glamorous look, lush but fibers still individually visible.",
  cateye:
    "Apply CAT-EYE wispy eyelash extensions: gradient lengths, shortest in the inner corner growing to longest at the outer corner, elongated lifted winged shape, seductive feline effect, visible wispy spikes at the outer third.",
  doll:
    "Apply DOLL-LOOK eyelash extensions: rounded center-focused shape, longest fibers in the middle of the eye, opens the eye vertically, romantic sweet doll effect.",
  fox: "Apply FOX-EYE eyelash extensions: sharp horizontal wing, shortest inner corner growing to a dramatic elongated outer corner, editorial high-fashion elongated eye shape.",
  wet: "Apply WET-LOOK spiky Kim-K style eyelash extensions: separated glossy spikes with visible gaps between clusters, trendy Korean anime effect, wet shiny appearance.",
};

const CURL_DESCRIPTIONS: Record<string, string> = {
  J: "J-curl: almost straight, very subtle lift, most natural look",
  B: "B-curl: gentle soft curve, natural everyday lift",
  C: "C-curl: classic medium curl, visible open-eye lift, most popular",
  CC: "CC-curl: between C and D, stronger glamorous lift",
  D: "D-curl: dramatic strong curl, maximum lift and eye-opening effect",
  L: "L-curl: flat base with sharp upward angle, ideal for hooded and droopy eyelids",
  M: "M-curl: strong upward kick with a modern lifted effect",
};

const THICKNESS_DESCRIPTIONS: Record<string, string> = {
  "0.03": "0.03mm ultra-fine fibers, extremely light and feathery",
  "0.05": "0.05mm very fine fibers, soft fluffy volume fans",
  "0.07": "0.07mm fine fibers, classic volume fan thickness",
  "0.10": "0.10mm medium fibers, defined but still soft",
};

const DENSITY_DESCRIPTIONS: Record<string, string> = {
  natural: "natural density: about 60-80 fibers per eye, every natural lash enhanced once",
  medium: "medium density: 2D-3D fans, clearly fuller but still elegant",
  full: "full density: 4D-6D fans, rich glamorous volume",
  mega: "mega density: 7D-10D fans, maximum dramatic black volume",
};

type Params = {
  lengthMm?: number;
  curl?: string;
  thickness?: string;
  density?: string;
};

function buildParamsPrompt(p: Params): string {
  const parts: string[] = [];
  if (typeof p.lengthMm === "number" && p.lengthMm >= 6 && p.lengthMm <= 18) {
    parts.push(`Fiber length: ${p.lengthMm}mm (scaled realistically to the eye size in the photo; use a natural length map — shorter 6-9mm at the inner corner, longest at the designed peak, slightly shorter again at the very outer tip).`);
  }
  if (p.curl && CURL_DESCRIPTIONS[p.curl]) {
    parts.push(`Curl: ${CURL_DESCRIPTIONS[p.curl]}. The curl shape must be clearly visible in side curvature of every fiber.`);
  }
  if (p.thickness && THICKNESS_DESCRIPTIONS[p.thickness]) {
    parts.push(`Fiber thickness: ${THICKNESS_DESCRIPTIONS[p.thickness]}.`);
  }
  if (p.density && DENSITY_DESCRIPTIONS[p.density]) {
    parts.push(`Density: ${DENSITY_DESCRIPTIONS[p.density]}.`);
  }
  if (!parts.length) return "";
  return (
    "TECHNICAL SPECIFICATION — follow it exactly, this is how a lash stylist would execute this set:\n" +
    parts.join("\n") +
    "\nThe result must look like a professional photo of exactly this specification."
  );
}

// Modele Google Gemini (Google AI Studio) przypisane do silników aplikacji.
// Można je nadpisać sekretami GEMINI_IMAGE_MODEL / GEMINI_IMAGE_MODEL_PRO.
const GOOGLE_MODELS: Record<string, string> = {
  fast: Deno.env.get("GEMINI_IMAGE_MODEL") ?? "gemini-3.1-flash-image",
  classic: Deno.env.get("GEMINI_IMAGE_MODEL") ?? "gemini-3.1-flash-image",
  pro: Deno.env.get("GEMINI_IMAGE_MODEL_PRO") ?? "gemini-3-pro-image",
};

// Proporcje obsługiwane przez modele obrazowe Gemini. Klient dopełnia zdjęcie do jednej z nich,
// a model dostaje tę samą proporcję w imageConfig, żeby nie przycinał ani nie zmieniał kadru.
const ASPECT_RATIOS = new Set(["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]);

function dataUrlToInlineData(url: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(url);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function generateWithGoogle(
  apiKey: string,
  engine: string,
  prompt: string,
  imageUrl: string,
  referenceImageUrl?: string,
  aspectRatio?: string,
): Promise<{ image?: string; status?: number; error?: string }> {
  const model = GOOGLE_MODELS[engine] ?? GOOGLE_MODELS.classic;
  const parts: unknown[] = [{ text: prompt }];
  const main = dataUrlToInlineData(imageUrl);
  if (main) parts.push({ inlineData: main });
  if (referenceImageUrl) {
    const ref = dataUrlToInlineData(referenceImageUrl);
    if (ref) parts.push({ inlineData: ref });
  }

  const request = () => fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
          ...(aspectRatio && ASPECT_RATIOS.has(aspectRatio) ? { imageConfig: { aspectRatio } } : {}),
        },
      }),
    },
  );

  // Przy chwilowym przeciążeniu modelu (500/503/504) jedna ponowna próba po krótkiej przerwie.
  let response = await request();
  for (let attempt = 1; !response.ok && attempt <= 2; attempt++) {
    const errText = await response.text();
    console.error(`Google AI error (model ${model}, próba ${attempt}):`, response.status, errText.slice(0, 1000));
    const info = describeGoogleError(response.status, errText, model);
    if (!info.retryable || attempt === 2) return { status: info.status, error: info.error };
    await new Promise((r) => setTimeout(r, 1500));
    response = await request();
  }

  const data = await response.json();
  const outParts = data?.candidates?.[0]?.content?.parts ?? [];
  for (const part of outParts) {
    const inline = part?.inlineData ?? part?.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType ?? inline.mime_type ?? "image/png";
      return { image: `data:${mime};base64,${inline.data}` };
    }
  }
  console.error("Google AI returned no image:", JSON.stringify(data).slice(0, 500));
  const blockReason = data?.promptFeedback?.blockReason;
  const finishReason = data?.candidates?.[0]?.finishReason;
  if (blockReason || /SAFETY|PROHIBITED|BLOCKLIST|IMAGE_SAFETY|RECITATION/.test(finishReason ?? "")) {
    return { status: 422, error: `Google AI odmówiło edycji tego zdjęcia (${blockReason ?? finishReason}). Spróbuj innego zdjęcia lub stylu.` };
  }
  return { status: 500, error: `AI nie zwróciło obrazu${finishReason ? ` (${finishReason})` : ""}. Spróbuj ponownie.` };
}

// deno-lint-ignore no-explicit-any
async function purgeExpiredVisualizations(adminDb: any) {
  try {
    const { data, error } = await adminDb.from("client_visualizations").select("id,image_path")
      .lte("expires_at", new Date().toISOString()).limit(200);
    if (error || !data?.length) return;
    const paths = data.map((v: { image_path: string }) => v.image_path);
    const removed = await adminDb.storage.from("client-visualizations").remove(paths);
    if (removed.error) return console.error("purge storage:", removed.error.message);
    await adminDb.from("client_visualizations").delete().in("id", data.map((v: { id: string }) => v.id));
  } catch (e) {
    console.error("purge visualizations:", e);
  }
}

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return jsonResponse({ error: "Zaloguj się, aby wygenerować wizualizację", code: "AUTH_REQUIRED" }, 401);
  const userDb = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const adminDb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await adminDb.auth.getUser(token);
  if (authError || !authData.user) return jsonResponse({ error: "Zaloguj się, aby wygenerować wizualizację", code: "AUTH_REQUIRED" }, 401);
  const userId = authData.user.id;
  let charged = false;
  let remaining: number | null = null;
  const refund = async () => {
    if (!charged) return;
    charged = false;
    await adminDb.rpc("refund_ai_credit", { p_user: userId });
  };

  try {
    const { imageUrl, style, engine, customDescription, referenceImageUrl, params, aspectRatio } = await req.json();
    if (!imageUrl || typeof imageUrl !== "string" || !imageUrl.startsWith("data:image/") || imageUrl.length > 12 * 1024 * 1024) {
      return jsonResponse({ error: "Prześlij poprawne zdjęcie (maks. 8 MB)" }, 400);
    }
    const { data: left, error: creditError } = await userDb.rpc("consume_ai_credit");
    if (creditError) {
      if (creditError.message.includes("NO_AI_CREDITS")) return jsonResponse({ error: "Wykorzystano dostępne wizualizacje. Kup pakiet 10 wizualizacji za 5 zł.", code: "NO_AI_CREDITS" }, 402);
      if (creditError.message.includes("ACCOUNT_NOT_APPROVED")) return jsonResponse({ error: "Konto wymaga akceptacji administratora" }, 403);
      throw creditError;
    }
    charged = true;
    remaining = left;

    if (!imageUrl || typeof imageUrl !== "string") {
      return new Response(JSON.stringify({ error: "imageUrl is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const basePrompt =
      STYLE_PROMPTS[style] ??
      (typeof customDescription === "string" && customDescription.trim()
        ? `Apply eyelash extensions in this style: ${customDescription.slice(0, 400)}.`
        : STYLE_PROMPTS.classic);

    const paramsPrompt = buildParamsPrompt(typeof params === "object" && params ? params : {});

    const hasReference = typeof referenceImageUrl === "string" && referenceImageUrl.startsWith("data:image/");
    const referencePrompt = hasReference
      ? "REFERENCE IMAGE: the second image shows the exact lash set to copy (a reference/inspiration photo, e.g. from Pinterest). Reproduce its lash style faithfully on the FIRST image: same curl, length map, density, thickness, direction and overall character of the lashes. Do not copy anything else from the reference — no face, no makeup, no background. Transfer ONLY the lashes."
      : "";

    const prompt = [basePrompt, paramsPrompt, referencePrompt, REALISM].filter(Boolean).join("\n\n");

    const googleKey = Deno.env.get("GEMINI_API_KEY");
    if (!googleKey) {
      await refund();
      return jsonResponse({ error: "Brak skonfigurowanego klucza AI (GEMINI_API_KEY)" }, 500);
    }
    const result = await generateWithGoogle(googleKey, engine, prompt, imageUrl, hasReference ? referenceImageUrl : undefined,
      typeof aspectRatio === "string" ? aspectRatio : undefined,
    );

    if (!result.image) {
      await refund();
      return jsonResponse({ error: result.error ?? "AI nie zwróciło obrazu" }, result.status ?? 500);
    }

    // Sprzątanie wizualizacji klientek starszych niż 7 dni (wiersze i pliki w Storage).
    await purgeExpiredVisualizations(adminDb);

    return jsonResponse({ image: result.image, credits: remaining });
  } catch (e) {
    await refund();
    console.error("lash-tryon error:", e);
    const msg = e instanceof Error ? e.message : "Unknown error";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
