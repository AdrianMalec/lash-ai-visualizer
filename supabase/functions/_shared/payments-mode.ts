/**
 * Tryb płatności wybierany zmienną PAYMENTS_MODE w supabase/functions/.env:
 * - `mock` (domyślnie): symulacja bez konta Stripe – płatność od razu jest opłacona,
 * - `stripe`: Stripe Checkout (z kluczem testowym sk_test_… nie są pobierane pieniądze).
 */
export type PaymentsMode = 'mock' | 'stripe';

export const MOCK_SESSION_PREFIX = 'cs_mock_';
export const MOCK_SUBSCRIPTION_DAYS = 30;
const DAY_MS = 86_400_000;

export function resolvePaymentsMode(value: string | null | undefined): PaymentsMode {
  const mode = (value ?? '').trim().toLowerCase();
  if (mode === '' || mode === 'mock') return 'mock';
  if (mode === 'stripe') return 'stripe';
  throw new Error(`Nieznany tryb płatności PAYMENTS_MODE="${value}". Użyj "mock" albo "stripe".`);
}

export const mockSessionId = (orderId: string) => `${MOCK_SESSION_PREFIX}${orderId}`;
export const isMockSessionId = (sessionId: string) => sessionId.startsWith(MOCK_SESSION_PREFIX);

/** Sprawdza, czy identyfikator sesji pasuje do trybu; zwraca komunikat błędu albo null. */
export function sessionModeError(sessionId: string, mode: PaymentsMode): string | null {
  if (mode === 'stripe' && isMockSessionId(sessionId)) return 'Symulowane płatności są wyłączone (PAYMENTS_MODE=stripe)';
  if (mode === 'mock' && !isMockSessionId(sessionId)) return 'Ta płatność pochodzi ze Stripe, a włączony jest tryb symulacji (PAYMENTS_MODE=mock)';
  return null;
}

export const mockPeriodEnd = (now: Date) => new Date(now.getTime() + MOCK_SUBSCRIPTION_DAYS * DAY_MS).toISOString();

type LocalSubscription = { status?: string | null; trial_ends_at?: string | null; current_period_end?: string | null };

/** Status abonamentu salonu w trybie symulacji, liczony tylko z lokalnej tabeli salon_subscriptions. */
export function mockSubscriptionStatus(local: LocalSubscription | null | undefined, now: Date) {
  const trialEndsAt = local?.trial_ends_at ?? new Date(now.getTime() + 14 * DAY_MS).toISOString();
  const periodEnd = local?.current_period_end ?? null;
  const paidUntil = periodEnd ? new Date(periodEnd).getTime() : 0;
  let status: string;
  if (local?.status === 'active' && paidUntil > now.getTime()) status = 'active';
  else if (new Date(trialEndsAt).getTime() > now.getTime()) status = 'trialing';
  else status = local?.status === 'canceled' ? 'canceled' : 'expired';
  return { status, trialEndsAt, currentPeriodEnd: status === 'active' ? periodEnd : null };
}
