import { describe, expect, it } from "vitest";
import { describeGoogleError } from "../../supabase/functions/lash-tryon/google-errors";

const body = (code: number, status: string, message: string, reason?: string) =>
  JSON.stringify({ error: { code, status, message, details: reason ? [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason }] : [] } });

const M = "gemini-3-pro-image";

describe("błędy Gemini API w lash-tryon", () => {
  it("rozpoznaje nieprawidłowy klucz", () => {
    const info = describeGoogleError(400, body(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.", "API_KEY_INVALID"), M);
    expect(info.error).toMatch(/GEMINI_API_KEY.*nieprawidłowy/);
    expect(info.retryable).toBe(false);
  });
  it("rozpoznaje wyłączone Generative Language API", () => {
    const info = describeGoogleError(403, body(403, "PERMISSION_DENIED", "Generative Language API has not been used in project 123 before or it is disabled.", "SERVICE_DISABLED"), M);
    expect(info.error).toMatch(/wyłączone/);
  });
  it("rozpoznaje brak modelu", () => {
    const info = describeGoogleError(404, body(404, "NOT_FOUND", `models/${M} is not found for API version v1beta`), M);
    expect(info.error).toMatch(/GEMINI_IMAGE_MODEL/);
    expect(info.error).toContain(M);
  });
  it("ponawia przy przeciążeniu modelu", () => {
    const info = describeGoogleError(503, body(503, "UNAVAILABLE", "The model is overloaded. Please try again later."), M);
    expect(info.retryable).toBe(true);
    expect(info.status).toBe(503);
  });
  it("zachowuje komunikat o limicie 0 na darmowym planie", () => {
    const info = describeGoogleError(429, "Quota exceeded ... limit: 0, model: gemini-3-pro-image", M);
    expect(info.error).toMatch(/płatności/);
  });
  it("pokazuje szczegóły dla nieznanego błędu 400", () => {
    const info = describeGoogleError(400, body(400, "INVALID_ARGUMENT", "Unsupported MIME type: image/gif"), M);
    expect(info.error).toContain("Unsupported MIME type: image/gif");
  });
  it("radzi sobie z ciałem, które nie jest JSON-em", () => {
    const info = describeGoogleError(502, "<html>Bad Gateway</html>", M);
    expect(info.error).toMatch(/HTTP 502/);
  });
});

describe("wyczerpane środki Gemini", () => {
  it("rozpoznaje 402 i starszy 429 z tym samym tekstem", () => {
    for (const status of [402, 429]) {
      const info = describeGoogleError(status, body(status, "RESOURCE_EXHAUSTED", "Your prepayment credits are depleted. Please go to AI Studio to manage your project and billing."), M);
      expect(info.error).toMatch(/Skończyły się środki/);
      expect(info.retryable).toBe(false);
    }
  });
});
