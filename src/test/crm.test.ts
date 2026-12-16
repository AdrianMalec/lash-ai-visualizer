import { describe, expect, it } from 'vitest';
import { canReview, refillDate, validEmail, validMapping } from '@/lib/crm';

describe('client CRM rules', () => {
  it('allows reviews only for completed visits', () => {
    expect(canReview('completed')).toBe(true);
    expect(canReview('confirmed')).toBe(false);
    expect(canReview('cancelled')).toBe(false);
  });
  it('schedules refill exactly 21 days after completion', () => {
    expect(refillDate('2026-12-01T10:00:00Z').toISOString()).toBe('2026-12-22T10:00:00.000Z');
  });
  it('validates optional email and lash lengths', () => {
    expect(validEmail('')).toBe(true);
    expect(validEmail('anna@example.com')).toBe(true);
    expect(validEmail('niepoprawny')).toBe(false);
    expect(validMapping({ inner_mm: 8, center_mm: 11, outer_mm: 13, curl: 'C', thickness: '0.07', density: 'naturalna', notes: '' })).toBe(true);
    expect(validMapping({ inner_mm: 3, center_mm: 11, outer_mm: 13, curl: 'C', thickness: '0.07', density: 'naturalna', notes: '' })).toBe(false);
  });
});
