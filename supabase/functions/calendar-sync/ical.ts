export type BusyEvent = { uid: string; starts_at: string; ends_at: string };
type Property = { value: string; params: Record<string, string> };
type VEvent = { properties: Map<string, Property[]> };

const unfold = (text: string) => text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
const property = (line: string): Property & { name: string } => {
  const colon = line.indexOf(':');
  const left = colon >= 0 ? line.slice(0, colon) : line;
  const [name, ...rawParams] = left.split(';');
  const params: Record<string, string> = {};
  for (const item of rawParams) { const [key, value] = item.split('='); if (key && value) params[key.toUpperCase()] = value.replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), value: colon >= 0 ? line.slice(colon + 1) : '', params };
};
const events = (text: string): VEvent[] => {
  const result: VEvent[] = []; let current: VEvent | null = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') { current = { properties: new Map() }; continue; }
    if (line === 'END:VEVENT') { if (current) result.push(current); current = null; continue; }
    if (!current) continue;
    const prop = property(line); const existing = current.properties.get(prop.name) ?? [];
    existing.push({ value: prop.value, params: prop.params }); current.properties.set(prop.name, existing);
  }
  return result;
};
const first = (event: VEvent, name: string) => event.properties.get(name)?.[0];
const offsetAt = (timestamp: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(timestamp));
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(timestamp / 1000) * 1000;
};
const zonedToUtc = (year: number, month: number, day: number, hour: number, minute: number, second: number, timeZone: string) => {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  return new Date(guess - offsetAt(guess, timeZone));
};
const parseDate = (prop: Property | undefined): { date: Date; allDay: boolean } | null => {
  if (!prop) return null;
  const dateOnly = prop.params.VALUE === 'DATE' || /^\d{8}$/.test(prop.value);
  const match = prop.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) return null;
  const [, y, m, d, h = '0', min = '0', s = '0', z] = match;
  if (z) return { date: new Date(Date.UTC(+y, +m - 1, +d, +h, +min, +s)), allDay: false };
  const timeZone = prop.params.TZID || 'Europe/Warsaw';
  try { return { date: zonedToUtc(+y, +m, +d, +h, +min, +s, timeZone), allDay: dateOnly }; } catch { return null; }
};
const untilDate = (value: string | undefined) => value ? parseDate({ value, params: {} })?.date.getTime() ?? Infinity : Infinity;
const rule = (value: string | undefined) => Object.fromEntries((value ?? '').split(';').filter(Boolean).map(part => part.split('=')));
const dayCode: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

export function parseIcsBusy(text: string, now = new Date(), horizonDays = 180): BusyEvent[] {
  const result: BusyEvent[] = [];
  const rangeStart = now.getTime() - 86400000;
  const rangeEnd = now.getTime() + horizonDays * 86400000;
  for (const event of events(text)) {
    if (first(event, 'STATUS')?.value.toUpperCase() === 'CANCELLED' || first(event, 'TRANSP')?.value.toUpperCase() === 'TRANSPARENT') continue;
    const start = parseDate(first(event, 'DTSTART'));
    const end = parseDate(first(event, 'DTEND'));
    if (!start || Number.isNaN(start.date.getTime())) continue;
    const duration = (end?.date.getTime() ?? start.date.getTime() + (start.allDay ? 86400000 : 3600000)) - start.date.getTime();
    if (duration <= 0) continue;
    const uid = first(event, 'UID')?.value || crypto.randomUUID();
    const recurrence = rule(first(event, 'RRULE')?.value);
    const excluded = new Set((event.properties.get('EXDATE') ?? []).flatMap(prop => prop.value.split(',').map(value => parseDate({ ...prop, value })?.date.toISOString())).filter(Boolean));
    const add = (timestamp: number, suffix = '') => {
      if (timestamp < rangeStart || timestamp > rangeEnd || excluded.has(new Date(timestamp).toISOString())) return;
      result.push({ uid: `${uid}${suffix}`, starts_at: new Date(timestamp).toISOString(), ends_at: new Date(timestamp + duration).toISOString() });
    };
    if (!recurrence.FREQ) { add(start.date.getTime()); continue; }
    const frequency = recurrence.FREQ.toUpperCase();
    if (!['DAILY', 'WEEKLY'].includes(frequency)) continue;
    const interval = Math.max(1, Number(recurrence.INTERVAL) || 1);
    const maxCount = Math.min(1000, Number(recurrence.COUNT) || 1000);
    const until = untilDate(recurrence.UNTIL);
    const weekdays = recurrence.BYDAY?.split(',').map(day => dayCode[day.slice(-2)]).filter(day => day !== undefined);
    let count = 0;
    const startTime = start.date.getTime();
    const finalTime = Math.min(rangeEnd, until);
    if (frequency === 'DAILY' || !weekdays?.length) {
      const step = (frequency === 'DAILY' ? 1 : 7) * interval * 86400000;
      for (let time = startTime; time <= finalTime && count < maxCount; time += step) { add(time, `-${count}`); count++; }
    } else {
      const firstDay = new Date(startTime); firstDay.setUTCDate(firstDay.getUTCDate() - firstDay.getUTCDay());
      for (let week = 0, time = firstDay.getTime(); time <= finalTime && count < maxCount; week++, time = firstDay.getTime() + week * 7 * interval * 86400000) {
        for (const weekday of weekdays) {
          const occurrence = time + weekday * 86400000; // firstDay zachowuje godzinę startu, więc wystarczy przesunąć o dzień tygodnia
          if (occurrence < startTime) continue;
          if (occurrence > finalTime || count >= maxCount) break;
          add(occurrence, `-${count}`); count++;
        }
      }
    }
  }
  return result.sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, 5000);
}

export function allowedCalendarUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'calendar.google.com' || host.endsWith('.google.com') || host === 'outlook.office365.com' || host === 'outlook.office.com' || host === 'outlook.live.com' || host.endsWith('.icloud.com'));
  } catch { return false; }
}
