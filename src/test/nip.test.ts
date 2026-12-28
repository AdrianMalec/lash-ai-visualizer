import { describe, expect, it } from 'vitest';
import { nipVerifyMode, parseRegistryResponse, registryUnavailable, validNip } from '../../supabase/functions/verify-nip/nip';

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

describe('tryb sprawdzania NIP i odpowiedzi wykazu MF', () => {
  it('domyślnie auto, nieznane wartości też auto', () => {
    expect(nipVerifyMode(undefined)).toBe('auto');
    expect(nipVerifyMode('cokolwiek')).toBe('auto');
    expect(nipVerifyMode('offline')).toBe('offline');
    expect(nipVerifyMode('registry')).toBe('registry');
  });

  it('gdy wykaz nie odpowiada: auto przepuszcza po sumie kontrolnej, registry blokuje', () => {
    expect(registryUnavailable('auto')).toEqual({ exists: true, source: 'checksum' });
    expect(registryUnavailable('registry').exists).toBe(false);
  });

  it('odczytuje firmę z odpowiedzi wykazu', () => {
    const r = parseRegistryResponse(200, { result: { subject: { name: 'FIRMA SP. Z O.O.', statusVat: 'Czynny', workingAddress: 'Warszawa' } } });
    expect(r).toEqual({ exists: true, source: 'registry', name: 'FIRMA SP. Z O.O.', status: 'Czynny', address: 'Warszawa' });
  });

  it('brak firmy w wykazie to odrzucenie, a błąd serwera MF to niedostępność', () => {
    expect(parseRegistryResponse(200, { result: { subject: null } })?.exists).toBe(false);
    expect(parseRegistryResponse(400, { code: 'WL-113', message: 'x' })?.exists).toBe(false);
    expect(parseRegistryResponse(503, null)).toBeNull();
    expect(parseRegistryResponse(429, null)).toBeNull();
  });
});
