import { describe, expect, it } from 'vitest';
import { bookingDate, bookingDay, canManageBooking, styleNote, validContact } from '@/lib/booking';

describe('validContact – przypadki brzegowe', () => {
  it('przyjmuje imię o długości dokładnie 2 znaków i ignoruje spacje na brzegach', () => {
    expect(validContact('Al', '500600700')).toBe(true);
    expect(validContact('  A  ', '500600700')).toBe(false);
  });
  it('odrzuca imię dłuższe niż 100 znaków', () => {
    expect(validContact('A'.repeat(100), '500600700')).toBe(true);
    expect(validContact('A'.repeat(101), '500600700')).toBe(false);
  });
  it('liczy tylko cyfry numeru telefonu (9–15)', () => {
    expect(validContact('Anna', '500-600-700')).toBe(true);
    expect(validContact('Anna', '12345678')).toBe(false);
    expect(validContact('Anna', '123456789012345')).toBe(true);
    expect(validContact('Anna', '1234567890123456')).toBe(false);
  });
  it('odrzuca zbyt długi zapis telefonu nawet przy poprawnej liczbie cyfr', () => {
    expect(validContact('Anna', '500 600 700' + ' '.repeat(25))).toBe(false);
  });
});

describe('canManageBooking – granica czasu', () => {
  it('nie pozwala zmieniać wizyty, która zaczyna się dokładnie teraz', () => {
    const now = Date.parse('2026-12-01T10:00:00Z');
    expect(canManageBooking('confirmed', '2026-12-01T10:00:00Z', now)).toBe(false);
    expect(canManageBooking('confirmed', '2026-12-01T10:00:01Z', now)).toBe(true);
  });
  it('nie pozwala zmieniać wizyt zrealizowanych', () => {
    expect(canManageBooking('completed', '2099-01-01T10:00:00Z')).toBe(false);
  });
});

describe('daty rezerwacji w strefie Europe/Warsaw', () => {
  it('bookingDate zwraca format RRRR-MM-DD', () => {
    expect(bookingDate(new Date('2026-03-29T00:30:00Z'))).toBe('2026-03-29');
    expect(bookingDate(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31');
    expect(bookingDate(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01');
  });
  it('bookingDay opisuje dzień po polsku', () => {
    expect(bookingDay('2026-12-16T10:00:00Z')).toBe('środa, 16 grudnia');
  });
});

describe('styleNote – opis stylizacji do uwag rezerwacji', () => {
  it('opisuje stylizację według zdjęcia inspiracji', () => {
    expect(styleNote({ mode: 'reference' })).toBe('Stylizacja z wizualizacji AI: Efekt według zdjęcia inspiracji');
  });
  it('tłumaczy gęstość i dodaje grubość', () => {
    expect(styleNote({ mode: 'custom', thickness: '0.07', density: 'mega' }))
      .toBe('Stylizacja z wizualizacji AI: Własna stylizacja, grubość 0.07 mm, gęstość mega');
    expect(styleNote({ mode: 'custom', density: 'medium' })).toContain('gęstość średnia');
  });
  it('zostawia nieznaną gęstość bez tłumaczenia', () => {
    expect(styleNote({ mode: 'custom', density: 'xyz' })).toContain('gęstość xyz');
  });
  it('obcina opis do 500 znaków (limit pola uwag)', () => {
    expect(styleNote({ mode: 'preset', name: 'X'.repeat(600) })).toHaveLength(500);
  });
});
