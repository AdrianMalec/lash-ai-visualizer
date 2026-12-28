import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
import { depositAmount, parsePriceCents } from '@/lib/payments';

describe('salon deposits', () => {
  it('charges the salon-configured percentage of the service price', () => {
    expect(depositAmount(22000, 30)).toBe(6600);
  });
  it('requires no deposit when the salon sets 0% or the service has no price', () => {
    expect(depositAmount(22000, 0)).toBe(0);
    expect(depositAmount(0, 30)).toBe(0);
  });
  it('never charges more than the service price', () => {
    expect(depositAmount(22000, 150)).toBe(22000);
  });
});

describe('service prices', () => {
  it('reads the amount from free-text prices', () => {
    expect(parsePriceCents('od 220 zł')).toBe(22000);
    expect(parsePriceCents('199,50 zł')).toBe(19950);
    expect(parsePriceCents('do ustalenia')).toBe(0);
  });
});
