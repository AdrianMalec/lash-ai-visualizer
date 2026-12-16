/**
 * Treść e-maili z potwierdzeniem wizyty i konfiguracja SMTP.
 * Plik nie importuje niczego z Deno ani npm, więc testują go zwykłe testy Vitest.
 *
 * SMTP ustawia się zmiennymi w supabase/functions/.env (wzór: .env.example):
 * - lokalnie domyślnie Mailpit z `npm run db:start`: kontener `inbucket`, port 1025, bez logowania
 *   (funkcje działają w tej samej sieci Dockera co Mailpit),
 * - na produkcji dowolny serwer SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE).
 */

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
};

type Env = Record<string, string | undefined>;

export const DEFAULT_SMTP_HOST = 'inbucket';
export const DEFAULT_SMTP_PORT = 1025;
export const DEFAULT_SMTP_FROM = 'LASHIQUE <rezerwacje@lashique.local>';

/** Czyta konfigurację SMTP ze zmiennych środowiskowych; rzuca błąd przy niepoprawnych wartościach. */
export function resolveSmtpConfig(env: Env): SmtpConfig {
  const value = (key: string) => env[key]?.trim() || undefined;
  const host = value('SMTP_HOST') ?? DEFAULT_SMTP_HOST;
  const port = value('SMTP_PORT') ? Number(value('SMTP_PORT')) : DEFAULT_SMTP_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Nieprawidłowy SMTP_PORT="${env.SMTP_PORT}"`);
  }
  const secureRaw = value('SMTP_SECURE')?.toLowerCase();
  if (secureRaw && !['true', 'false', '1', '0'].includes(secureRaw)) {
    throw new Error(`Nieprawidłowy SMTP_SECURE="${env.SMTP_SECURE}". Użyj true albo false.`);
  }
  // Bez jawnego ustawienia: szyfrowane połączenie od początku tylko na porcie 465 (SMTPS).
  const secure = secureRaw ? secureRaw === 'true' || secureRaw === '1' : port === 465;
  const user = value('SMTP_USER');
  const pass = value('SMTP_PASS');
  if (Boolean(user) !== Boolean(pass)) throw new Error('Ustaw razem SMTP_USER i SMTP_PASS albo żadnej z nich');
  return { host, port, secure, user, pass, from: value('SMTP_FROM') ?? DEFAULT_SMTP_FROM };
}

export type BookingEmailDetails = {
  kind: 'new' | 'rescheduled';
  salonName: string;
  salonCity: string;
  salonAddress: string;
  service: string;
  employee: string;
  startsAt: string;
  durationMin: number;
  price: string;
  depositCents: number;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  notes: string;
};

export type EmailMessage = { to: string; subject: string; text: string; html: string };

const TIME_ZONE = 'Europe/Warsaw';

export const formatVisitDate = (iso: string) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

export const formatVisitTime = (iso: string) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Kwota w groszach jako tekst, np. 4000 → „40,00 zł”. Spacje niełamiące zamieniamy na zwykłe dla klientów poczty. */
export const formatPlnCents = (cents: number) =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(cents / 100).replace(/\u00a0|\u202f/g, ' ');

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Usuwa znaki nowej linii, żeby dane z formularza nie mogły dopisać nagłówków do tematu wiadomości. */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

type Row = [label: string, value: string];

function visitRows(d: BookingEmailDetails): Row[] {
  const location = [d.salonAddress, d.salonCity].filter(Boolean).join(', ');
  return [
    ['Salon', d.salonName],
    ['Adres', location || 'nie podano'],
    ['Usługa', d.service],
    ['Stylistka', d.employee || 'nieprzypisana'],
    ['Termin', `${formatVisitDate(d.startsAt)}, godz. ${formatVisitTime(d.startsAt)} (czas polski)`],
    ['Czas trwania', `${d.durationMin} min`],
    ['Cena', d.price || 'nie podano'],
    ['Zadatek', d.depositCents > 0 ? `${formatPlnCents(d.depositCents)} – opłacony online` : 'brak'],
  ];
}

const textBlock = (intro: string, rows: Row[], outro: string) =>
  [intro, '', ...rows.map(([label, value]) => `${label}: ${value}`), '', outro].join('\n');

const htmlBlock = (title: string, intro: string, rows: Row[], outro: string) => `<!doctype html>
<html lang="pl"><body style="font-family:Arial,sans-serif;color:#222;line-height:1.5">
<h1 style="font-size:22px">${escapeHtml(title)}</h1>
<p>${escapeHtml(intro)}</p>
<table cellpadding="6" style="border-collapse:collapse">
${rows.map(([label, value]) => `<tr><td style="color:#777">${escapeHtml(label)}</td><td><strong>${escapeHtml(value)}</strong></td></tr>`).join('\n')}
</table>
<p>${escapeHtml(outro)}</p>
</body></html>`;

/** Wiadomość dla klientki. */
export function clientEmail(d: BookingEmailDetails): EmailMessage {
  const rescheduled = d.kind === 'rescheduled';
  const title = rescheduled ? 'Termin wizyty zmieniony' : 'Wizyta potwierdzona';
  const intro = `Dzień dobry ${oneLine(d.clientName)}, ${rescheduled ? 'zmieniłaś termin wizyty. Nowe szczegóły:' : 'Twoja wizyta jest zarezerwowana. Szczegóły:'}`;
  const remaining = d.depositCents > 0 ? ' Pozostałą kwotę zapłacisz w salonie.' : '';
  const outro = `Wizytę możesz zmienić lub anulować w zakładce „Moje wizyty”.${remaining}`;
  const rows = visitRows(d);
  return {
    to: d.clientEmail,
    subject: oneLine(`${title}: ${d.service}, ${formatVisitDate(d.startsAt)} ${formatVisitTime(d.startsAt)} – ${d.salonName}`),
    text: textBlock(intro, rows, outro),
    html: htmlBlock(title, intro, rows, outro),
  };
}

/** Powiadomienie dla salonu. */
export function salonEmail(d: BookingEmailDetails, to: string): EmailMessage {
  const rescheduled = d.kind === 'rescheduled';
  const title = rescheduled ? 'Klientka zmieniła termin wizyty' : 'Nowa rezerwacja online';
  const intro = rescheduled ? 'Klientka przeniosła wizytę na nowy termin:' : 'W kalendarzu salonu pojawiła się nowa wizyta:';
  const rows: Row[] = [
    ...visitRows(d).filter(([label]) => label !== 'Salon' && label !== 'Adres'),
    ['Klientka', d.clientName],
    ['Telefon', d.clientPhone],
    ['E-mail', d.clientEmail || 'nie podano'],
    ['Uwagi', d.notes || 'brak'],
  ];
  const outro = 'Szczegóły wizyty są w panelu salonu w zakładce „Kalendarz”.';
  return {
    to,
    subject: oneLine(`${title}: ${d.service}, ${formatVisitDate(d.startsAt)} ${formatVisitTime(d.startsAt)}`),
    text: textBlock(intro, rows, outro),
    html: htmlBlock(title, intro, rows, outro),
  };
}

export type SalonChange = 'cancelled' | 'rescheduled';

/**
 * Wiadomość dla klientki, gdy to salon odwołał wizytę albo przeniósł ją na inny termin.
 * Przy przeniesieniu `d.startsAt` to już nowy termin, a `previousStartsAt` – stary.
 */
export function salonChangeEmail(d: BookingEmailDetails, change: SalonChange, previousStartsAt?: string): EmailMessage {
  const cancelled = change === 'cancelled';
  const title = cancelled ? 'Salon odwołał wizytę' : 'Salon zmienił termin wizyty';
  const was = previousStartsAt ? ` (wcześniej: ${formatVisitDate(previousStartsAt)}, godz. ${formatVisitTime(previousStartsAt)})` : '';
  const intro = cancelled
    ? `Dzień dobry ${oneLine(d.clientName)}, niestety salon ${oneLine(d.salonName)} odwołał Twoją wizytę:`
    : `Dzień dobry ${oneLine(d.clientName)}, salon ${oneLine(d.salonName)} przeniósł Twoją wizytę na nowy termin${was}:`;
  const deposit = cancelled && d.depositCents > 0 ? ' W sprawie zwrotu zadatku skontaktuj się z salonem.' : '';
  const outro = cancelled
    ? `Możesz zarezerwować nowy termin w zakładce „Rezerwacje”.${deposit}`
    : 'Jeśli nowy termin Ci nie pasuje, zmień go lub anuluj w zakładce „Moje wizyty”.';
  const rows = visitRows(d);
  return {
    to: d.clientEmail,
    subject: oneLine(`${title}: ${d.service}, ${formatVisitDate(d.startsAt)} ${formatVisitTime(d.startsAt)} – ${d.salonName}`),
    text: textBlock(intro, rows, outro),
    html: htmlBlock(title, intro, rows, outro),
  };
}

export const isEmail = (value: string | null | undefined): value is string =>
  !!value && value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
