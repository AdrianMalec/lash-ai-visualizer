import { describe, expect, it } from 'vitest';
import { APPOINTMENT_STATUS, canComplete, needsRescheduleNotice } from '@/lib/salon-appointments';
import { type BookingEmailDetails, salonChangeEmail } from '../../supabase/functions/_shared/booking-email';

const visit: BookingEmailDetails = {
  kind: 'new', salonName: 'Glamour Lash Studio', salonCity: 'Warszawa', salonAddress: 'ul. Złota 44',
  service: 'Rzęsy 2D', employee: 'Anna Nowak', startsAt: '2026-12-18T14:00:00+00:00', durationMin: 120,
  price: '220 zł', depositCents: 4400, clientName: 'Ola Kowalska', clientPhone: '+48 500 600 700',
  clientEmail: 'ola@example.com', notes: '',
};

describe('statusy wizyt w panelu salonu', () => {
  it('ma polskie nazwy wszystkich statusów z bazy', () => {
    expect(Object.keys(APPOINTMENT_STATUS).sort()).toEqual(['cancelled', 'completed', 'confirmed']);
  });

  it('pozwala oznaczyć jako zrealizowaną tylko potwierdzoną wizytę, która już się zaczęła', () => {
    const now = new Date('2026-12-18T15:00:00Z');
    expect(canComplete('confirmed', '2026-12-18T14:00:00Z', now)).toBe(true);
    expect(canComplete('confirmed', '2026-12-18T16:00:00Z', now)).toBe(false);
    expect(canComplete('cancelled', '2026-12-18T14:00:00Z', now)).toBe(false);
    expect(canComplete('completed', '2026-12-18T14:00:00Z', now)).toBe(false);
    expect(canComplete('confirmed', undefined, now)).toBe(false);
  });

  it('powiadamia o przeniesieniu tylko klientkę z kontem lub e-mailem i tylko przy zmianie godziny', () => {
    const online = { starts_at: '2026-12-18T14:00:00+00:00', client_id: 'u1', client_email: '', status: 'confirmed' };
    expect(needsRescheduleNotice(online, '2026-12-18T15:00:00.000Z')).toBe(true);
    expect(needsRescheduleNotice(online, '2026-12-18T14:00:00.000Z')).toBe(false);
    expect(needsRescheduleNotice({ ...online, client_id: null }, '2026-12-18T15:00:00.000Z')).toBe(false);
    expect(needsRescheduleNotice({ ...online, client_id: null, client_email: 'a@b.pl' }, '2026-12-18T15:00:00.000Z')).toBe(true);
    expect(needsRescheduleNotice({ ...online, status: 'completed' }, '2026-12-18T15:00:00.000Z')).toBe(false);
    expect(needsRescheduleNotice(undefined, '2026-12-18T15:00:00.000Z')).toBe(false);
  });
});

describe('e-mail do klientki o zmianie przez salon', () => {
  it('odwołanie: temat, treść i informacja o zadatku', () => {
    const mail = salonChangeEmail(visit, 'cancelled');
    expect(mail.to).toBe('ola@example.com');
    expect(mail.subject).toContain('Salon odwołał wizytę');
    expect(mail.text).toContain('odwołał Twoją wizytę');
    expect(mail.text).toContain('zwrotu zadatku');
  });

  it('przeniesienie: podaje nowy i poprzedni termin w czasie polskim', () => {
    const mail = salonChangeEmail(visit, 'rescheduled', '2026-12-18T09:00:00+00:00');
    expect(mail.subject).toContain('Salon zmienił termin wizyty');
    expect(mail.text).toContain('godz. 15:00');
    expect(mail.text).toContain('wcześniej: piątek, 18 grudnia 2026, godz. 10:00');
  });

  it('nie wpuszcza HTML ani nowych linii z danych klientki', () => {
    const mail = salonChangeEmail({ ...visit, clientName: '<b>Ola</b>', service: 'Rzęsy\r\nBcc: x@y.pl' }, 'cancelled');
    expect(mail.html).not.toContain('<b>Ola</b>');
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});
