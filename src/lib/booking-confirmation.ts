import { supabase } from '@/integrations/supabase/client';
import { functionErrorMessage } from '@/lib/function-errors';

export type Delivery = 'sent' | 'failed' | 'skipped';
export type ConfirmationResult =
  | { ok: true; client: Delivery; salon: Delivery; clientEmail: string; alreadySent?: boolean }
  | { ok: false; error: string };

/** Prosi funkcję send-booking-confirmation o maile do klientki i salonu. Nigdy nie rzuca: rezerwacja i tak jest zapisana. */
export async function sendBookingConfirmation(appointmentId: string): Promise<ConfirmationResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ client: Delivery; salon: Delivery; clientEmail: string; alreadySent?: boolean }>(
      'send-booking-confirmation', { body: { appointment_id: appointmentId } },
    );
    if (error) return { ok: false, error: await functionErrorMessage(error, 'send-booking-confirmation', 'Nie udało się wysłać e-maila z potwierdzeniem.') };
    if (!data) return { ok: false, error: 'Nie udało się wysłać e-maila z potwierdzeniem.' };
    return { ok: true, ...data };
  } catch {
    return { ok: false, error: 'Nie udało się wysłać e-maila z potwierdzeniem.' };
  }
}

/** Tekst pod podsumowaniem wizyty: czy i dokąd poszedł e-mail. */
export function confirmationMessage(result: ConfirmationResult | null): { tone: 'pending' | 'ok' | 'warn'; text: string } {
  if (!result) return { tone: 'pending', text: 'Wysyłamy potwierdzenie e-mailem…' };
  if ('error' in result) return { tone: 'warn', text: `${result.error} Wizyta jest zarezerwowana – szczegóły znajdziesz w „Moje wizyty”.` };
  if (result.alreadySent) return { tone: 'ok', text: `Potwierdzenie tej wizyty zostało już wysłane${result.clientEmail ? ` na ${result.clientEmail}` : ''}.` };
  if (result.client === 'sent') {
    return { tone: 'ok', text: `Potwierdzenie wysłaliśmy na ${result.clientEmail}.${result.salon === 'sent' ? ' Salon też dostał powiadomienie.' : ''}` };
  }
  if (result.client === 'skipped') return { tone: 'warn', text: 'Twoje konto nie ma adresu e-mail, więc nie wysłaliśmy potwierdzenia. Wizyta jest zarezerwowana.' };
  return { tone: 'warn', text: 'Nie udało się wysłać e-maila z potwierdzeniem. Wizyta jest zarezerwowana – szczegóły znajdziesz w „Moje wizyty”.' };
}
