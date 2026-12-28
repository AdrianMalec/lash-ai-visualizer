import { describe, expect, it } from 'vitest';
import { REFILL_DAYS, refillDate, validEmail, validMapping, type LashMappingInput } from '@/lib/crm';

const mapping = (inner: number, center: number, outer: number): LashMappingInput =>
  ({ inner_mm: inner, center_mm: center, outer_mm: outer, curl: 'C', thickness: '0.07', density: 'naturalna', notes: '' });

describe('mapa rzęs – zakres 4–20 mm (zgodny z CHECK w bazie)', () => {
  it('przyjmuje wartości graniczne', () => {
    expect(validMapping(mapping(4, 12, 20))).toBe(true);
  });
  it('odrzuca wartości poza zakresem w każdej strefie', () => {
    expect(validMapping(mapping(8, 21, 12))).toBe(false);
    expect(validMapping(mapping(8, 12, 3))).toBe(false);
  });
  it('odrzuca długości ułamkowe i NaN', () => {
    expect(validMapping(mapping(8.5, 12, 12))).toBe(false);
    expect(validMapping(mapping(Number.NaN, 12, 12))).toBe(false);
  });
});

describe('przypomnienie o uzupełnieniu', () => {
  it('przechodzi przez koniec roku', () => {
    expect(refillDate('2026-12-20T09:00:00Z').toISOString()).toBe('2027-01-10T09:00:00.000Z');
  });
  it('nie przesuwa godziny przy zmianie czasu (liczone w UTC)', () => {
    expect(refillDate('2026-03-15T10:00:00Z').toISOString()).toBe('2026-04-05T10:00:00.000Z');
  });
  it('używa stałej 21 dni', () => {
    expect(REFILL_DAYS).toBe(21);
  });
});

describe('validEmail', () => {
  it('odrzuca adresy ze spacją lub bez domeny', () => {
    expect(validEmail('anna @example.com')).toBe(false);
    expect(validEmail('anna@example')).toBe(false);
  });
  it('odrzuca adresy dłuższe niż 254 znaki', () => {
    expect(validEmail(`${'a'.repeat(250)}@x.pl`)).toBe(false);
  });
});
