import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SMTP_FROM, DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT, type BookingEmailDetails,
  clientEmail, escapeHtml, formatPlnCents, isEmail, resolveSmtpConfig, salonEmail,
} from '../../supabase/functions/_shared/booking-email';

const visit: BookingEmailDetails = {
  kind: 'new', salonName: 'Glamour Lash Studio', salonCity: 'Warszawa', salonAddress: 'ul. Złota 44',
  service: 'Rzęsy 2D', employee: 'Anna Nowak', startsAt: '2026-12-18T09:00:00+00:00', durationMin: 120,
  price: '220 zł', depositCents: 4400, clientName: 'Ola Kowalska', clientPhone: '+48 500 600 700',
  clientEmail: 'ola@example.com', notes: 'Stylizacja z wizualizacji AI: Efekt Cat Eye',
};

describe('konfiguracja SMTP z env', () => {
  it('bez zmiennych wysyła do lokalnego Mailpita (inbucket:1025, bez logowania)', () => {
    const smtp = resolveSmtpConfig({});
    expect(smtp).toEqual({ host: DEFAULT_SMTP_HOST, port: DEFAULT_SMTP_PORT, secure: false, user: undefined, pass: undefined, from: DEFAULT_SMTP_FROM });
    expect(smtp.host).toBe('inbucket');
    expect(smtp.port).toBe(1025);
  });

  it('puste wartości z pliku .env traktuje jak brak ustawienia', () => {
    expect(resolveSmtpConfig({ SMTP_HOST: '', SMTP_PORT: ' ', SMTP_SECURE: '', SMTP_USER: '', SMTP_PASS: '' }).host).toBe('inbucket');
  });

  it('czyta prawdziwy serwer: port 465 domyślnie szyfrowany, 587 przez STARTTLS', () => {
    const env = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'salon', SMTP_PASS: 'sekret', SMTP_FROM: 'Salon <a@example.com>' };
    expect(resolveSmtpConfig({ ...env, SMTP_PORT: '465' })).toMatchObject({ host: 'smtp.example.com', port: 465, secure: true, user: 'salon', pass: 'sekret', from: 'Salon <a@example.com>' });
    expect(resolveSmtpConfig({ ...env, SMTP_PORT: '587' }).secure).toBe(false);
    expect(resolveSmtpConfig({ ...env, SMTP_PORT: '587', SMTP_SECURE: 'true' }).secure).toBe(true);
  });

  it('odrzuca niepoprawne wartości', () => {
    expect(() => resolveSmtpConfig({ SMTP_PORT: 'abc' })).toThrow(/SMTP_PORT/);
    expect(() => resolveSmtpConfig({ SMTP_PORT: '70000' })).toThrow(/SMTP_PORT/);
    expect(() => resolveSmtpConfig({ SMTP_SECURE: 'tak' })).toThrow(/SMTP_SECURE/);
    expect(() => resolveSmtpConfig({ SMTP_USER: 'tylko-login' })).toThrow(/SMTP_USER i SMTP_PASS/);
  });
});

describe('e-mail do klientki', () => {
  it('zawiera salon, usługę, termin w czasie polskim, cenę i zadatek', () => {
    const mail = clientEmail(visit);
    expect(mail.to).toBe('ola@example.com');
    expect(mail.subject).toBe('Wizyta potwierdzona: Rzęsy 2D, piątek, 18 grudnia 2026 10:00 – Glamour Lash Studio');
    expect(mail.text).toContain('Salon: Glamour Lash Studio');
    expect(mail.text).toContain('Adres: ul. Złota 44, Warszawa');
    expect(mail.text).toContain('Termin: piątek, 18 grudnia 2026, godz. 10:00 (czas polski)');
    expect(mail.text).toContain('Cena: 220 zł');
    expect(mail.text).toContain('Zadatek: 44,00 zł – opłacony online');
    expect(mail.text).toContain('Pozostałą kwotę zapłacisz w salonie');
    expect(mail.html).toContain('<strong>Rzęsy 2D</strong>');
  });

  it('bez zadatku nie wspomina o dopłacie, a po zmianie terminu ma inny temat', () => {
    const mail = clientEmail({ ...visit, depositCents: 0, kind: 'rescheduled' });
    expect(mail.text).toContain('Zadatek: brak');
    expect(mail.text).not.toContain('Pozostałą kwotę');
    expect(mail.subject).toMatch(/^Termin wizyty zmieniony:/);
  });

  it('uwzględnia czas letni przy przeliczaniu godziny', () => {
    expect(clientEmail({ ...visit, startsAt: '2027-07-01T08:00:00Z' }).text).toContain('godz. 10:00');
  });

  it('nie wpuszcza HTML ani nowych linii z danych formularza', () => {
    const mail = clientEmail({ ...visit, clientName: '<b>Ola</b>', service: 'Rzęsy\r\nBcc: x@example.com' });
    expect(mail.html).toContain('&lt;b&gt;Ola&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Ola</b>');
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});

describe('powiadomienie dla salonu', () => {
  it('trafia na adres salonu i zawiera dane klientki oraz uwagi', () => {
    const mail = salonEmail(visit, 'glamour@example.com');
    expect(mail.to).toBe('glamour@example.com');
    expect(mail.subject).toMatch(/^Nowa rezerwacja online: Rzęsy 2D/);
    expect(mail.text).toContain('Klientka: Ola Kowalska');
    expect(mail.text).toContain('Telefon: +48 500 600 700');
    expect(mail.text).toContain('E-mail: ola@example.com');
    expect(mail.text).toContain('Uwagi: Stylizacja z wizualizacji AI: Efekt Cat Eye');
    expect(mail.text).toContain('Stylistka: Anna Nowak');
    expect(mail.text).not.toContain('Salon: ');
  });

  it('informuje o zmianie terminu', () => {
    expect(salonEmail({ ...visit, kind: 'rescheduled' }, 'glamour@example.com').subject).toMatch(/^Klientka zmieniła termin wizyty/);
  });
});

describe('pomocnicze', () => {
  it('formatuje kwoty i sprawdza adresy', () => {
    expect(formatPlnCents(4400)).toBe('44,00 zł');
    expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
    expect(isEmail('ola@example.com')).toBe(true);
    expect(isEmail('ola@example')).toBe(false);
    expect(isEmail('')).toBe(false);
    expect(isEmail(null)).toBe(false);
  });
});
