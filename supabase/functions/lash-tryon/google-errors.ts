// Tłumaczenie błędów Gemini API (Google AI Studio) na komunikaty dla użytkownika.
// Google zwraca ciało w formacie { error: { code, status, message, details } }; wcześniej każdy
// nieobsłużony status kończył się ogólnym „Błąd Google AI”, przez co nie było widać przyczyny.

export type GoogleErrorInfo = { status: number; error: string; retryable: boolean };

type GoogleErrorBody = { error?: { code?: number; status?: string; message?: string; details?: unknown[] } };

function parseBody(bodyText: string): { status: string; message: string; reasons: string[] } {
  try {
    const parsed = JSON.parse(bodyText) as GoogleErrorBody;
    const err = parsed?.error ?? {};
    const reasons = (Array.isArray(err.details) ? err.details : [])
      .map((d) => (d && typeof d === "object" ? (d as { reason?: unknown }).reason : undefined))
      .filter((r): r is string => typeof r === "string");
    return { status: err.status ?? "", message: err.message ?? "", reasons };
  } catch {
    return { status: "", message: bodyText.slice(0, 300), reasons: [] };
  }
}

/** Komunikat i status HTTP, które funkcja lash-tryon odda aplikacji dla nieudanej odpowiedzi Google. */
export function describeGoogleError(httpStatus: number, bodyText: string, model: string): GoogleErrorInfo {
  const { status, message, reasons } = parseBody(bodyText);
  const has = (re: RegExp) => re.test(message) || re.test(status) || reasons.some((r) => re.test(r));
  const detail = message ? ` Szczegóły z Google: ${message.slice(0, 300)}` : "";

  // Wyczerpane środki przedpłacone: Google zwraca 402, a wcześniej (i nadal czasem) 429 z tym samym tekstem.
  if (httpStatus === 402 || /prepayment credits are depleted|credits? (are |is )?depleted|BILLING_DISABLED|billing account/i.test(bodyText)) {
    return { status: 503, retryable: false, error: "Skończyły się środki na koncie Gemini (Google AI Studio). Doładuj je w Google AI Studio → Billing, aby generować wizualizacje." };
  }
  if (httpStatus === 429) {
    if (/limit: 0\b/.test(bodyText)) {
      return { status: 503, retryable: false, error: `Model ${model} nie jest dostępny dla tego klucza Gemini (limit 0 na darmowym planie). Włącz płatności dla projektu w Google AI Studio.` };
    }
    return { status: 429, retryable: false, error: "Limit zapytań do Google AI został wyczerpany. Spróbuj ponownie za chwilę lub zmień silnik." };
  }
  if (has(/API_KEY_INVALID|API key not valid|API_KEY_EXPIRED|expired/i)) {
    return { status: 500, retryable: false, error: "Klucz GEMINI_API_KEY jest nieprawidłowy lub wygasł. Wygeneruj nowy w Google AI Studio i wpisz go do sekretów funkcji." };
  }
  if (has(/SERVICE_DISABLED|has not been used in project|is disabled/i)) {
    return { status: 500, retryable: false, error: "Gemini API (Generative Language API) jest wyłączone w projekcie Google tego klucza. Włącz je w Google Cloud Console albo użyj klucza z Google AI Studio." };
  }
  if (has(/API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED|API_KEY_SERVICE_BLOCKED|referer|blocked/i)) {
    return { status: 500, retryable: false, error: "Klucz GEMINI_API_KEY ma ograniczenia (strony, adresy IP lub API), które blokują wywołanie z serwera. Zdejmij ograniczenia klucza lub dopuść Generative Language API." };
  }
  if (has(/location is not supported|FAILED_PRECONDITION.*billing|enable billing/i) && httpStatus === 400) {
    return { status: 503, retryable: false, error: `Google odrzuciło zapytanie dla modelu ${model}: wymagane są płatności w projekcie Google AI Studio lub region nie jest obsługiwany.${detail}` };
  }
  if (httpStatus === 403 || status === "PERMISSION_DENIED") {
    return { status: 500, retryable: false, error: `Klucz GEMINI_API_KEY nie ma dostępu do modelu ${model}.${detail}` };
  }
  if (httpStatus === 404 || status === "NOT_FOUND") {
    return { status: 500, retryable: false, error: `Model ${model} nie istnieje albo nie jest dostępny dla tego klucza. Ustaw inny model w sekretach GEMINI_IMAGE_MODEL / GEMINI_IMAGE_MODEL_PRO.${detail}` };
  }
  if (httpStatus === 400) {
    return { status: 400, retryable: false, error: `Google AI odrzuciło zapytanie (np. nieobsługiwany format zdjęcia).${detail}` };
  }
  if (httpStatus === 503 || httpStatus === 500 || httpStatus === 504 || status === "UNAVAILABLE" || status === "INTERNAL") {
    return { status: 503, retryable: true, error: "Model Google AI jest chwilowo przeciążony. Spróbuj ponownie za chwilę albo wybierz inny silnik." };
  }
  return { status: 500, retryable: false, error: `Błąd Google AI (HTTP ${httpStatus}).${detail}` };
}
