import { describe, expect, it } from 'vitest';
import { validNip } from '../../supabase/functions/verify-nip/nip';

describe('walidacja NIP (suma kontrolna)', () => {
  it('akceptuje NIP z poprawną cyfrą kontrolną', () => {
    // 5260250274 – NIP Ministerstwa Finansów, publicznie dostępny
    expect(validNip('5260250274')).toBe(true);
    expect(validNip('1234563218')).toBe(true);
  });

  it('odrzuca NIP z błędną cyfrą kontrolną', () => {
    expect(validNip('5260250275')).toBe(false);
    expect(validNip('1234563219')).toBe(false);
  });

  it('wymaga dokładnie 10 cyfr bez separatorów', () => {
    expect(validNip('')).toBe(false);
    expect(validNip('526025027')).toBe(false);
    expect(validNip('52602502740')).toBe(false);
    expect(validNip('526-025-02-74')).toBe(false);
    expect(validNip('52602502a4')).toBe(false);
  });

  it('odrzuca NIP, dla którego reszta z dzielenia wynosi 10', () => {
    // suma ważona 9 cyfr = 10 (mod 11), więc żadna cyfra kontrolna nie pasuje
    expect(validNip('0000000020')).toBe(false);
    expect(validNip('0000000025')).toBe(false);
  });
});
