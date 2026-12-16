// Bezpośrednie wywołanie Google Gemini API (generateContent) do porównania zdjęć rzęs.
// Plik nie zależy od Deno, dzięki czemu logikę budowania zapytania i odczytu odpowiedzi
// można testować w Vitest.

export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
export const DEFAULT_MATCH_MODEL = "gemini-3.6-flash";

export type InlineImage = { mimeType: string; data: string };
export type GeminiPart = { text: string } | { inlineData: InlineImage };

export class GeminiError extends Error {
  constructor(public httpStatus: number, message: string) {
    super(message);
    this.name = "GeminiError";
  }
}

/** Zamienia data URL (data:image/png;base64,...) na część inlineData. */
export function dataUrlToInline(url: string): InlineImage | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(url);
  return match ? { mimeType: match[1], data: match[2] } : null;
}

/** Koduje bajty do base64 w porcjach, żeby nie przekroczyć limitu argumentów. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Pobiera zdjęcie (np. podpisany URL ze Storage) i zwraca je jako inlineData. */
export async function fetchImageInline(url: string, signal?: AbortSignal): Promise<InlineImage | null> {
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  const mimeType = (response.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!/^image\/(png|jpeg|webp|heic|heif)$/.test(mimeType)) return null;
  return { mimeType, data: bytesToBase64(new Uint8Array(await response.arrayBuffer())) };
}

export const LASH_SIMILARITY_SCHEMA = {
  type: "object",
  required: ["target_visible", "scores"],
  properties: {
    target_visible: { type: "boolean" },
    scores: {
      type: "array",
      items: {
        type: "object",
        required: ["photo_id", "score", "reason", "visible_lashes"],
        properties: {
          photo_id: { type: "string" },
          score: { type: "number" },
          reason: { type: "string" },
          visible_lashes: { type: "boolean" },
        },
      },
    },
  },
} as const;

/** Treść zapytania generateContent z odpowiedzią wymuszoną jako JSON zgodny ze schematem. */
export function buildGenerateContentBody(parts: GeminiPart[], schema: unknown) {
  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: schema,
      temperature: 0,
      // Ocena podobieństwa nie wymaga długiego rozumowania; "low" skraca czas odpowiedzi.
      thinkingConfig: { thinkingLevel: "low" },
    },
  };
}

/** Skleja tekst z pierwszego kandydata odpowiedzi Gemini. */
export function extractText(data: unknown): string {
  type Part = { text?: unknown; thought?: unknown };
  const parts = (data as { candidates?: { content?: { parts?: Part[] } }[] } | null)?.candidates?.[0]?.content?.parts ?? [];
  return parts.map(p => (typeof p?.text === "string" && !p.thought ? p.text : "")).join("");
}

export async function generateJson(
  apiKey: string,
  model: string,
  parts: GeminiPart[],
  schema: unknown,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(buildGenerateContentBody(parts, schema)),
    signal,
  });
  if (!response.ok) {
    // Nie logujemy treści zapytania (zdjęcia); tylko krótki fragment błędu.
    const detail = (await response.text()).slice(0, 300);
    throw new GeminiError(response.status, `Gemini API ${response.status}: ${detail}`);
  }
  const text = extractText(await response.json());
  if (!text) throw new GeminiError(502, "Gemini API returned no text");
  return text;
}
