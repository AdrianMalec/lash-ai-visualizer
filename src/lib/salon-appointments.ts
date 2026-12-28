import { supabase } from '@/integrations/supabase/client';
import { functionErrorMessage } from '@/lib/function-errors';

/** Statusy wizyty widoczne w panelu salonu (w bazie: confirmed, completed, cancelled). */
export const APPOINTMENT_STATUS: Record<string, string> = {
  confirmed: 'Potwierdzona',
  completed: 'Zrealizowana',
  cancelled: 'Odwołana',
};

/** Wizytę można oznaczyć jako zrealizowaną dopiero od jej rozpoczęcia (wtedy klientka może wystawić opinię). */
export const canComplete = (status: string | undefined, startsAt: string | undefined, now = new Date()) =>
  status === 'confirmed' && !!startsAt && new Date(startsAt).getTime() <= now.getTime();

/** Czy zmiana terminu przez salon wymaga powiadomienia klientki: tylko dla wizyty z kontem lub e-mailem, gdy termin się zmienił. */
export const needsRescheduleNotice = (
  before: { starts_at?: string; client_id?: string | null; client_email?: string | null; status?: string } | undefined,
  newStartsAt: string,
) => !!before?.starts_at && before.status === 'confirmed' && !!(before.client_id || before.client_email)
  && new Date(before.starts_at).getTime() !== new Date(newStartsAt).getTime();

export type ChangeNotice = { ok: true; sent: boolean; email?: string } | { ok: false; error: string };

/** Prosi funkcję notify-appointment-change o e-mail do klientki. Nigdy nie rzuca: zmiana w kalendarzu jest już zapisana. */
export async function notifyClient(appointmentId: string, change: 'cancelled' | 'rescheduled', previousStartsAt?: string): Promise<ChangeNotice> {
  try {
    const { data, error } = await supabase.functions.invoke<{ client: 'sent' | 'failed' | 'skipped'; clientEmail?: string }>(
      'notify-appointment-change',
      { body: { appointment_id: appointmentId, change, ...(previousStartsAt ? { previous_starts_at: previousStartsAt } : {}) } },
    );
    if (error) return { ok: false, error: await functionErrorMessage(error, 'notify-appointment-change', 'Nie udało się powiadomić klientki.') };
    if (data?.client === 'failed') return { ok: false, error: 'Nie udało się wysłać e-maila do klientki.' };
    return { ok: true, sent: data?.client === 'sent', email: data?.clientEmail };
  } catch {
    return { ok: false, error: 'Nie udało się powiadomić klientki.' };
  }
}
