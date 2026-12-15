import { describe, expect, it } from 'vitest';
import { allowedCalendarUrl, parseIcsBusy } from '../../supabase/functions/calendar-sync/ical';

const calendar = (event: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${event}\r\nEND:VCALENDAR`;

describe('iCal busy time', () => {
  it('reads Warsaw wall time with daylight-saving offset', () => {
    const result = parseIcsBusy(calendar('BEGIN:VEVENT\r\nUID:one\r\nDTSTART;TZID=Europe/Warsaw:20260701T100000\r\nDTEND;TZID=Europe/Warsaw:20260701T110000\r\nEND:VEVENT'), new Date('2026-06-01T00:00:00Z'));
    expect(result[0]).toEqual({ uid: 'one-0', starts_at: '2026-07-01T08:00:00.000Z', ends_at: '2026-07-01T09:00:00.000Z' });
  });
  it('ignores free and cancelled events', () => {
    const result = parseIcsBusy(calendar('BEGIN:VEVENT\r\nUID:free\r\nTRANSP:TRANSPARENT\r\nDTSTART:20261220T100000Z\r\nDTEND:20261220T110000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:cancelled\r\nSTATUS:CANCELLED\r\nDTSTART:20261221T100000Z\r\nDTEND:20261221T110000Z\r\nEND:VEVENT'), new Date('2026-12-15T00:00:00Z'));
    expect(result).toEqual([]);
  });
  it('expands a weekly recurrence with a concrete count', () => {
    const result = parseIcsBusy(calendar('BEGIN:VEVENT\r\nUID:weekly\r\nDTSTART:20261216T100000Z\r\nDTEND:20261216T110000Z\r\nRRULE:FREQ=WEEKLY;COUNT=2\r\nEND:VEVENT'), new Date('2026-12-15T00:00:00Z'));
    expect(result.map(event => event.starts_at)).toEqual(['2026-12-16T10:00:00.000Z', '2026-12-23T10:00:00.000Z']);
  });
  it('accepts known HTTPS calendar providers and rejects unsafe URLs', () => {
    expect(allowedCalendarUrl('https://calendar.google.com/calendar/ical/private/basic.ics')).toBe(true);
    expect(allowedCalendarUrl('http://calendar.google.com/calendar/ical/private/basic.ics')).toBe(false);
    expect(allowedCalendarUrl('https://localhost/secret')).toBe(false);
  });
});
