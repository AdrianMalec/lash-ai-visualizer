import { describe, expect, it } from 'vitest';
import { expiryValid, formatCardNumber, formatExpiry, luhnValid, payByBlik, payByCard } from '@/lib/mock-checkout';

const NOW = new Date('2026-12-16T12:00:00Z');
const card = (number: string, extra: Partial<{ expiry: string; cvc: string; name: string }> = {}) =>
  payByCard({ number, expiry: '12/30', cvc: '123', name: 'Anna Nowak', ...extra }, NOW);

describe('symulowana płatność kartą', () => {
  it('przyjmuje kartę testową 4242', () => {
    expect(card('4242 4242 4242 4242')).toEqual({ ok: true });
  });
  it('odrzuca karty testowe odmowy i braku środków', () => {
    expect(card('4000 0000 0000 0002')).toMatchObject({ ok: false, declined: true, reason: expect.stringMatching(/odrzucił/) });
    expect(card('4000000000009995')).toMatchObject({ ok: false, reason: expect.stringMatching(/środków/) });
  });
  it('sprawdza numer, datę, CVC i nazwisko', () => {
    expect(card('4242 4242 4242 4241')).toEqual({ ok: false, reason: 'Nieprawidłowy numer karty' });
    expect(card('4242 4242 4242 4242', { expiry: '11/26' }).ok).toBe(false);
    expect(card('4242 4242 4242 4242', { expiry: '12/26' }).ok).toBe(true);
    expect(card('4242 4242 4242 4242', { cvc: '12' }).ok).toBe(false);
    expect(card('4242 4242 4242 4242', { name: ' ' }).ok).toBe(false);
  });
  it('formatuje pola jak w prawdziwej bramce', () => {
    expect(formatCardNumber('42424242424242429999')).toBe('4242 4242 4242 4242');
    expect(formatExpiry('1230')).toBe('12/30');
    expect(formatExpiry('1')).toBe('1');
    expect(luhnValid('4242424242424242')).toBe(true);
    expect(expiryValid('13/30', NOW)).toBe(false);
  });
});

describe('symulowany BLIK', () => {
  it('przyjmuje 6 cyfr, odrzuca 000000 i złe kody', () => {
    expect(payByBlik('123456')).toEqual({ ok: true });
    expect(payByBlik('000000')).toMatchObject({ ok: false, declined: true });
    expect(payByBlik('12345').ok).toBe(false);
  });
});
