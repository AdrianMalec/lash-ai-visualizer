import { describe, expect, it } from 'vitest';
import { allowedCalendarUrl, parseIcsBusy } from '../../supabase/functions/calendar-sync/ical';

const calendar = (...lines: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');
const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const now = new Date('2026-12-15T00:00:00Z');

describe('parseIcsBusy – dodatkowe przypadki', () => {
  it('pomija wystąpienia wykluczone przez EXDATE', () => {
    const result = parseIcsBusy(calendar(event('UID:ex', 'DTSTART:20261216T100000Z', 'DTEND:20261216T110000Z', 'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE:20261217T100000Z')), now);
    expect(result.map(e => e.starts_at)).toEqual(['2026-12-16T10:00:00.000Z', '2026-12-18T10:00:00.000Z']);
  });

  it('kończy powtarzanie na dacie UNTIL', () => {
    const result = parseIcsBusy(calendar(event('UID:until', 'DTSTART:20261216T100000Z', 'DTEND:20261216T110000Z', 'RRULE:FREQ=DAILY;UNTIL=20261218T235959Z')), now);
    expect(result).toHaveLength(3);
  });

  it('obsługuje BYDAY w regule tygodniowej', () => {
    // 2026-12-14 to poniedziałek
    const result = parseIcsBusy(calendar(event('UID:mwf', 'DTSTART:20261214T090000Z', 'DTEND:20261214T100000Z', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=4')), now);
    expect(result.map(e => e.starts_at)).toEqual([
      '2026-12-14T09:00:00.000Z', '2026-12-16T09:00:00.000Z', '2026-12-18T09:00:00.000Z', '2026-12-21T09:00:00.000Z',
    ]);
  });

  it('BYDAY z interwałem 2 tygodni pomija dni przed startem serii', () => {
    // start w środę 2026-12-16; poniedziałek tego tygodnia jest przed startem i nie powinien się pojawić
    const result = parseIcsBusy(calendar(event('UID:biweekly', 'DTSTART:20261216T090000Z', 'DTEND:20261216T100000Z', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=3')), now);
    expect(result.map(e => e.starts_at)).toEqual(['2026-12-16T09:00:00.000Z', '2026-12-28T09:00:00.000Z', '2026-12-30T09:00:00.000Z']);
  });

  it('traktuje wydarzenie całodniowe jako 24 h w czasie warszawskim', () => {
    const [busy] = parseIcsBusy(calendar(event('UID:day', 'DTSTART;VALUE=DATE:20261224')), now);
    expect(busy).toEqual({ uid: 'day', starts_at: '2026-12-23T23:00:00.000Z', ends_at: '2026-12-24T23:00:00.000Z' });
  });

  it('przyjmuje 1 h, gdy brakuje DTEND', () => {
    const [busy] = parseIcsBusy(calendar(event('UID:noend', 'DTSTART:20261220T100000Z')), now);
    expect(busy.ends_at).toBe('2026-12-20T11:00:00.000Z');
  });

  it('skleja zawinięte linie (RFC 5545 line folding)', () => {
    const [busy] = parseIcsBusy(calendar(event('UID:fol', ' ded', 'DTSTART:20261220T100000Z', 'DTEND:20261220T110000Z')), now);
    expect(busy.uid).toBe('folded');
  });

  it('pomija wydarzenia z końcem przed początkiem i nieobsługiwane reguły', () => {
    const result = parseIcsBusy(calendar(
      event('UID:bad', 'DTSTART:20261220T110000Z', 'DTEND:20261220T100000Z'),
      event('UID:monthly', 'DTSTART:20261220T100000Z', 'DTEND:20261220T110000Z', 'RRULE:FREQ=MONTHLY'),
    ), now);
    expect(result).toEqual([]);
  });

  it('ignoruje wydarzenia poza horyzontem i starsze niż dobę', () => {
    const result = parseIcsBusy(calendar(
      event('UID:old', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z'),
      event('UID:far', 'DTSTART:20271201T100000Z', 'DTEND:20271201T110000Z'),
    ), now, 30);
    expect(result).toEqual([]);
  });

  it('sortuje wyniki chronologicznie', () => {
    const result = parseIcsBusy(calendar(
      event('UID:b', 'DTSTART:20261222T100000Z', 'DTEND:20261222T110000Z'),
      event('UID:a', 'DTSTART:20261220T100000Z', 'DTEND:20261220T110000Z'),
    ), now);
    expect(result.map(e => e.uid)).toEqual(['a', 'b']);
  });
});

describe('allowedCalendarUrl – ochrona przed SSRF', () => {
  it('akceptuje Outlook i iCloud przez HTTPS', () => {
    expect(allowedCalendarUrl('https://outlook.office365.com/owa/calendar/x/reachcalendar.ics')).toBe(true);
    expect(allowedCalendarUrl('https://p01-caldav.icloud.com/published/2/abc')).toBe(true);
  });
  it('odrzuca domeny podszywające się pod dostawców', () => {
    expect(allowedCalendarUrl('https://calendar.google.com.evil.example/x.ics')).toBe(false);
    expect(allowedCalendarUrl('https://notgoogle.com/x.ics')).toBe(false);
    expect(allowedCalendarUrl('https://icloud.com.attacker.example/x.ics')).toBe(false);
  });
  it('odrzuca adresy IP, inne protokoły i niepoprawne URL-e', () => {
    expect(allowedCalendarUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(allowedCalendarUrl('file:///etc/passwd')).toBe(false);
    expect(allowedCalendarUrl('nie-url')).toBe(false);
  });
});
