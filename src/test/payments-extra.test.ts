import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
import { AI_PACK, SALON_PLAN, depositAmount, formatPln, parsePriceCents } from '@/lib/payments';
import { AI_PACK_AMOUNT, AI_PACK_CREDITS } from '../../supabase/functions/_shared/payment-config';

describe('zaliczki – zaokrąglanie', () => {
  it('zaokrągla do pełnych groszy', () => {
    expect(depositAmount(19950, 33)).toBe(6584); // 6583,5 → 6584
    expect(depositAmount(1, 50)).toBe(1);
  });
  it('traktuje ujemny procent jak brak zaliczki', () => {
    expect(depositAmount(10000, -10)).toBe(0);
  });
});

describe('parsePriceCents', () => {
  it('akceptuje kropkę i przecinek oraz jedną cyfrę po przecinku', () => {
    expect(parsePriceCents('150.5 zł')).toBe(15050);
    expect(parsePriceCents('150,5 zł')).toBe(15050);
  });
  it('bierze pierwszą kwotę z zakresu cen', () => {
    expect(parsePriceCents('180–250 zł')).toBe(18000);
  });
  it('zwraca 0 dla pustego tekstu', () => {
    expect(parsePriceCents('')).toBe(0);
  });
});

describe('formatPln', () => {
  it('formatuje grosze jako kwotę w złotych', () => {
    const normalize = (s: string) => s.replace(/\s/g, ' ');
    expect(normalize(formatPln(500))).toBe('5,00 zł');
    expect(normalize(formatPln(22000))).toBe('220,00 zł');
  });
});

describe('spójność cennika frontend ↔ funkcje serwerowe', () => {
  it('pakiet AI ma tyle samo kredytów i tę samą cenę po obu stronach', () => {
    expect(AI_PACK.credits).toBe(AI_PACK_CREDITS);
    expect(AI_PACK.price).toBe(`${AI_PACK_AMOUNT / 100} zł`);
  });
  it('okres próbny salonu to 14 dni', () => {
    expect(SALON_PLAN.trialDays).toBe(14);
  });
});
