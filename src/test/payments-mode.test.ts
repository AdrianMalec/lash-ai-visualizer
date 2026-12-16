import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
import { SALON_PLAN } from '@/lib/payments';
import {
  MOCK_SUBSCRIPTION_DAYS, isMockSessionId, mockPeriodEnd, mockSessionId, mockSubscriptionStatus,
  resolvePaymentsMode, sessionModeError,
} from '../../supabase/functions/_shared/payments-mode';
import {
  AI_PACK_AMOUNT, SALON_PLAN_AMOUNT, aiPackPriceData, depositPriceData, salonPlanPriceData,
} from '../../supabase/functions/_shared/payment-config';

const NOW = new Date('2026-12-16T12:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

describe('PAYMENTS_MODE', () => {
  it('domyślnie włącza symulację', () => {
    expect(resolvePaymentsMode(undefined)).toBe('mock');
    expect(resolvePaymentsMode('')).toBe('mock');
    expect(resolvePaymentsMode('  ')).toBe('mock');
  });
  it('rozpoznaje oba tryby bez względu na wielkość liter i spacje', () => {
    expect(resolvePaymentsMode('mock')).toBe('mock');
    expect(resolvePaymentsMode(' Stripe ')).toBe('stripe');
  });
  it('odrzuca literówki zamiast po cichu wybierać tryb', () => {
    expect(() => resolvePaymentsMode('strpie')).toThrow(/PAYMENTS_MODE/);
  });
});

describe('identyfikatory symulowanych płatności', () => {
  const orderId = '3f1c2a5e-8b7d-4c1e-9a0f-1234567890ab';
  it('przechodzą walidację verify-payment (prefiks cs_) i są rozpoznawane jako symulacja', () => {
    const id = mockSessionId(orderId);
    expect(id.startsWith('cs_')).toBe(true);
    expect(isMockSessionId(id)).toBe(true);
    expect(isMockSessionId('cs_test_a1B2c3')).toBe(false);
  });
  it('tryb stripe nie przyjmuje symulowanej płatności', () => {
    expect(sessionModeError(mockSessionId(orderId), 'stripe')).toMatch(/wyłączone/);
    expect(sessionModeError('cs_test_a1B2c3', 'stripe')).toBeNull();
  });
  it('tryb mock nie udaje, że prawdziwa sesja Stripe jest opłacona', () => {
    expect(sessionModeError('cs_test_a1B2c3', 'mock')).toMatch(/symulacji/);
    expect(sessionModeError(mockSessionId(orderId), 'mock')).toBeNull();
  });
});

describe('symulowany abonament salonu', () => {
  it('wykupienie daje 30 dni', () => {
    expect(MOCK_SUBSCRIPTION_DAYS).toBe(30);
    expect(mockPeriodEnd(NOW)).toBe(days(30));
  });
  it('opłacony abonament jest aktywny do końca okresu', () => {
    const result = mockSubscriptionStatus({ status: 'active', trial_ends_at: days(-20), current_period_end: days(10) }, NOW);
    expect(result).toEqual({ status: 'active', trialEndsAt: days(-20), currentPeriodEnd: days(10) });
  });
  it('po końcu okresu i bez okresu próbnego abonament wygasa', () => {
    expect(mockSubscriptionStatus({ status: 'active', trial_ends_at: days(-40), current_period_end: days(-1) }, NOW).status).toBe('expired');
  });
  it('nowy salon bez wpisu dostaje 14 dni okresu próbnego', () => {
    expect(mockSubscriptionStatus(null, NOW)).toEqual({ status: 'trialing', trialEndsAt: days(14), currentPeriodEnd: null });
  });
  it('anulowanie w trakcie okresu próbnego wraca do okresu próbnego, a po nim zostaje anulowane', () => {
    expect(mockSubscriptionStatus({ status: 'canceled', trial_ends_at: days(5), current_period_end: null }, NOW).status).toBe('trialing');
    expect(mockSubscriptionStatus({ status: 'canceled', trial_ends_at: days(-5), current_period_end: null }, NOW).status).toBe('canceled');
  });
});

describe('ceny wysyłane do Stripe Checkout', () => {
  it('nie zależą od identyfikatorów cen z konkretnego konta Stripe', () => {
    expect(aiPackPriceData()).toMatchObject({ currency: 'pln', unit_amount: AI_PACK_AMOUNT });
    expect(depositPriceData(6600)).toMatchObject({ currency: 'pln', unit_amount: 6600 });
    expect(salonPlanPriceData()).toMatchObject({ currency: 'pln', unit_amount: SALON_PLAN_AMOUNT, recurring: { interval: 'month' } });
  });
  it('abonament kosztuje tyle samo na stronie i w Stripe', () => {
    expect(SALON_PLAN.price).toBe(`${SALON_PLAN_AMOUNT / 100} zł / miesiąc`);
    expect(SALON_PLAN.amountCents).toBe(SALON_PLAN_AMOUNT);
  });
});
