/**
 * Symulowana bramka płatności (PAYMENTS_MODE=mock). Udaje formularz karty i BLIK,
 * z kartami testowymi na wzór Stripe, żeby dało się pokazać udaną i odrzuconą płatność.
 */
/** `declined`: dane poprawne, ale „bank” odrzucił płatność (pokazywane po autoryzacji, jak w prawdziwej bramce). */
export type MockOutcome = { ok: boolean; reason?: string; declined?: boolean };

export const MOCK_CARDS = [
  { number: '4242 4242 4242 4242', result: 'płatność udana' },
  { number: '4000 0000 0000 0002', result: 'karta odrzucona' },
  { number: '4000 0000 0000 9995', result: 'brak środków' },
];
export const MOCK_BLIK = [
  { code: 'dowolne 6 cyfr', result: 'płatność udana' },
  { code: '000000', result: 'kod odrzucony' },
];

const digits = (value: string) => value.replace(/\D/g, '');

/** Grupuje numer karty po 4 cyfry, maks. 16 cyfr. */
export const formatCardNumber = (value: string) => digits(value).slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');

/** Formatuje datę ważności jako MM/RR. */
export const formatExpiry = (value: string) => {
  const d = digits(value).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

export const luhnValid = (value: string) => {
  const d = digits(value);
  if (d.length < 12 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
};

export const expiryValid = (value: string, now: Date) => {
  const match = value.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
};

export function payByCard(card: { number: string; expiry: string; cvc: string; name: string }, now = new Date()): MockOutcome {
  if (card.name.trim().length < 2) return { ok: false, reason: 'Podaj imię i nazwisko z karty' };
  if (!luhnValid(card.number)) return { ok: false, reason: 'Nieprawidłowy numer karty' };
  if (!expiryValid(card.expiry, now)) return { ok: false, reason: 'Nieprawidłowa lub minięta data ważności' };
  if (!/^\d{3,4}$/.test(card.cvc)) return { ok: false, reason: 'Kod CVC to 3 cyfry' };
  const number = digits(card.number);
  if (number === '4000000000000002') return { ok: false, declined: true, reason: 'Bank odrzucił płatność. Użyj innej karty.' };
  if (number === '4000000000009995') return { ok: false, declined: true, reason: 'Brak wystarczających środków na karcie.' };
  return { ok: true };
}

export function payByBlik(code: string): MockOutcome {
  if (!/^\d{6}$/.test(code)) return { ok: false, reason: 'Kod BLIK ma 6 cyfr' };
  if (code === '000000') return { ok: false, declined: true, reason: 'Kod BLIK został odrzucony. Wygeneruj nowy w aplikacji banku.' };
  return { ok: true };
}
