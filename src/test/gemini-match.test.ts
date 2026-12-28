import { describe, expect, it } from "vitest";
import {
  buildGenerateContentBody,
  bytesToBase64,
  dataUrlToInline,
  extractText,
  LASH_SIMILARITY_SCHEMA,
} from "../../supabase/functions/match-salons/gemini";

describe("Gemini – dopasowanie salonów", () => {
  it("zamienia data URL na inlineData", () => {
    expect(dataUrlToInline("data:image/png;base64,QUJD")).toEqual({ mimeType: "image/png", data: "QUJD" });
    expect(dataUrlToInline("https://example.com/a.png")).toBeNull();
  });

  it("koduje bajty do base64 także dla dużych tablic", () => {
    expect(bytesToBase64(new TextEncoder().encode("ABC"))).toBe("QUJD");
    const big = new Uint8Array(100_000).fill(65);
    expect(atob(bytesToBase64(big))).toHaveLength(100_000);
  });

  it("wymusza odpowiedź JSON zgodną ze schematem", () => {
    const body = buildGenerateContentBody([{ text: "x" }], LASH_SIMILARITY_SCHEMA);
    expect(body.contents[0].parts).toEqual([{ text: "x" }]);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toBe(LASH_SIMILARITY_SCHEMA);
  });

  it("skleja tekst odpowiedzi i pomija części z rozumowaniem", () => {
    const data = { candidates: [{ content: { parts: [{ text: "myślę", thought: true }, { text: '{"a":' }, { text: "1}" }] } }] };
    expect(JSON.parse(extractText(data))).toEqual({ a: 1 });
    expect(extractText({})).toBe("");
  });
});
