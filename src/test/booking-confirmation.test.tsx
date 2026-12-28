import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { rpc, invoke, SALON, SERVICE, EMPLOYEE, SLOT, APPOINTMENT_ID } = vi.hoisted(() => {
  const SALON = { id: '11111111-1111-4111-8111-111111111111', name: 'Glamour Lash Studio', city: 'Warszawa', image_url: null, stylist: '' };
  const SERVICE = { id: '22222222-2222-4222-8222-222222222222', salon_id: SALON.id, name: 'Rzęsy 2D', description: '', duration_min: 120, price: '220 zł', price_cents: 22000 };
  const EMPLOYEE = { id: '33333333-3333-4333-8333-333333333333', salon_id: SALON.id, name: 'Anna Nowak', role: 'Stylistka', avatar_url: null };
  const SLOT = '2026-12-18T09:00:00+00:00';
  const APPOINTMENT_ID = '44444444-4444-4444-8444-444444444444';
  return { rpc: vi.fn(), invoke: vi.fn(), SALON, SERVICE, EMPLOYEE, SLOT, APPOINTMENT_ID };
});

vi.mock('@/integrations/supabase/client', () => {
  const rows: Record<string, unknown> = {
    salon_services: [SERVICE],
    salon_employees: [EMPLOYEE],
    salons: { deposit_percent: 0, address: 'ul. Złota 44' },
  };
  const query = (table: string) => {
    const result = { data: rows[table], error: null };
    const chain: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order']) chain[method] = () => chain;
    chain.maybeSingle = () => Promise.resolve(result);
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return chain;
  };
  return {
    supabase: {
      auth: {
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        getSession: () => Promise.resolve({ data: { session: { user: { id: 'client-1' } } } }),
      },
      rpc,
      from: query,
      functions: { invoke },
    },
  };
});

import Bookings from '@/pages/Bookings';
import { confirmationMessage, sendBookingConfirmation } from '@/lib/booking-confirmation';

beforeEach(() => {
  rpc.mockReset();
  invoke.mockReset();
  rpc.mockImplementation((name: string) => {
    if (name === 'booking_salons') return Promise.resolve({ data: [SALON], error: null });
    if (name === 'booking_slots') return Promise.resolve({ data: [{ starts_at: SLOT }], error: null });
    if (name === 'book_appointment') return Promise.resolve({ data: APPOINTMENT_ID, error: null });
    if (name === 'my_appointments') return Promise.resolve({ data: [], error: null });
    return Promise.resolve({ data: null, error: null });
  });
});

describe('potwierdzenie wizyty w aplikacji', () => {
  it('po kliknięciu „Potwierdź rezerwację” zostaje podsumowanie wizyty i wysyłany jest e-mail', async () => {
    invoke.mockResolvedValue({ data: { client: 'sent', salon: 'sent', clientEmail: 'ola@example.com' }, error: null });
    render(<MemoryRouter initialEntries={[`/bookings?salon=${SALON.id}`]}><Bookings /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: /Rzęsy 2D/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Anna Nowak/ }));
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }));
    fireEvent.click(screen.getByRole('button', { name: /Dalej/ }));
    fireEvent.change(screen.getByLabelText('Imię i nazwisko'), { target: { value: 'Ola Kowalska' } });
    fireEvent.change(screen.getByLabelText('Telefon'), { target: { value: '500600700' } });
    fireEvent.click(screen.getByRole('button', { name: /Potwierdź rezerwację/ }));

    expect(await screen.findByRole('heading', { name: 'Wizyta potwierdzona' })).toBeInTheDocument();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('send-booking-confirmation', { body: { appointment_id: APPOINTMENT_ID } }));
    expect(await screen.findByText('Potwierdzenie wysłaliśmy na ola@example.com. Salon też dostał powiadomienie.')).toBeInTheDocument();

    // Podsumowanie nie znika po odświeżeniu listy wizyt (wcześniej przeładowanie salonów odmontowywało ekran).
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('my_appointments'));
    expect(screen.getByRole('heading', { name: 'Wizyta potwierdzona' })).toBeInTheDocument();
    expect(rpc.mock.calls.filter(([name]) => name === 'booking_salons')).toHaveLength(1);
    expect(screen.getByText('Glamour Lash Studio, ul. Złota 44, Warszawa')).toBeInTheDocument();
    expect(screen.getByText('Rzęsy 2D')).toBeInTheDocument();
    expect(screen.getByText(/piątek, 18 grudnia, godz\. 10:00/)).toBeInTheDocument();
    expect(screen.getByText('220 zł')).toBeInTheDocument();
    expect(screen.getByText('Bez zadatku – płatność w salonie')).toBeInTheDocument();
  });

  it('gdy e-mail się nie wyśle, podsumowanie zostaje z ostrzeżeniem', async () => {
    invoke.mockResolvedValue({ data: { client: 'failed', salon: 'sent', clientEmail: 'ola@example.com' }, error: null });
    render(<MemoryRouter initialEntries={[`/bookings?salon=${SALON.id}`]}><Bookings /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Rzęsy 2D/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Anna Nowak/ }));
    fireEvent.click(await screen.findByRole('button', { name: '10:00' }));
    fireEvent.click(screen.getByRole('button', { name: /Dalej/ }));
    fireEvent.change(screen.getByLabelText('Imię i nazwisko'), { target: { value: 'Ola Kowalska' } });
    fireEvent.change(screen.getByLabelText('Telefon'), { target: { value: '500600700' } });
    fireEvent.click(screen.getByRole('button', { name: /Potwierdź rezerwację/ }));
    expect(await screen.findByText(/Nie udało się wysłać e-maila z potwierdzeniem/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Wizyta potwierdzona' })).toBeInTheDocument();
  });
});

describe('sendBookingConfirmation', () => {
  it('zamienia błąd funkcji na komunikat i nie rzuca wyjątku', async () => {
    invoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError' } });
    await expect(sendBookingConfirmation(APPOINTMENT_ID)).resolves.toEqual({ ok: false, error: expect.stringContaining('npm run functions:serve') });
    invoke.mockRejectedValue(new Error('offline'));
    await expect(sendBookingConfirmation(APPOINTMENT_ID)).resolves.toEqual({ ok: false, error: 'Nie udało się wysłać e-maila z potwierdzeniem.' });
  });
});

describe('confirmationMessage', () => {
  it('opisuje każdy wynik wysyłki', () => {
    expect(confirmationMessage(null)).toEqual({ tone: 'pending', text: 'Wysyłamy potwierdzenie e-mailem…' });
    expect(confirmationMessage({ ok: true, client: 'sent', salon: 'skipped', clientEmail: 'a@b.pl' }).text).toBe('Potwierdzenie wysłaliśmy na a@b.pl.');
    expect(confirmationMessage({ ok: true, client: 'skipped', salon: 'skipped', clientEmail: '', alreadySent: true }).tone).toBe('ok');
    expect(confirmationMessage({ ok: true, client: 'skipped', salon: 'sent', clientEmail: '' }).tone).toBe('warn');
    expect(confirmationMessage({ ok: false, error: 'Błąd.' }).text).toMatch(/^Błąd\. Wizyta jest zarezerwowana/);
  });
});
