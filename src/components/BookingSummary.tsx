import { Link } from 'react-router-dom';
import { CalendarDays, Check, Loader2, Mail, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { bookingDay, bookingTime } from '@/lib/booking';
import { confirmationMessage, type ConfirmationResult } from '@/lib/booking-confirmation';
import { formatPln } from '@/lib/payments';

export type BookingSummaryDetails = {
  title: string;
  salonName: string;
  salonCity?: string;
  salonAddress?: string;
  service: string;
  employee?: string | null;
  startsAt: string;
  durationMin?: number;
  price?: string | null;
  depositCents?: number;
};

/** Ekran po potwierdzeniu wizyty: podsumowanie i informacja o wysłanym e-mailu. */
export function BookingSummary({ details, email, onMine }: { details: BookingSummaryDetails; email: ConfirmationResult | null; onMine?: () => void }) {
  const status = confirmationMessage(email);
  const location = [details.salonAddress, details.salonCity].filter(Boolean).join(', ');
  const rows: [string, string][] = [
    ['Salon', location ? `${details.salonName}, ${location}` : details.salonName],
    ['Usługa', details.service],
    ['Termin', `${bookingDay(details.startsAt)}, godz. ${bookingTime(details.startsAt)} (czas polski)`],
    ...(details.employee ? [['Stylistka', details.employee] as [string, string]] : []),
    ...(details.durationMin ? [['Czas trwania', `${details.durationMin} min`] as [string, string]] : []),
    ['Cena', details.price || 'Cena niepodana'],
    ...(details.depositCents === undefined ? [] : [['Zadatek', details.depositCents > 0 ? `${formatPln(details.depositCents)} – opłacony, resztę płacisz w salonie` : 'Bez zadatku – płatność w salonie'] as [string, string]]),
  ];
  const StatusIcon = status.tone === 'pending' ? Loader2 : status.tone === 'ok' ? Mail : TriangleAlert;
  return <section aria-labelledby="booking-summary-title" className="max-w-xl w-full text-left space-y-6">
    <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><Check size={28} /></span><h2 id="booking-summary-title" className="font-display text-4xl">{details.title}</h2></div>
    <dl className="border border-border divide-y divide-border">
      {rows.map(([label, value]) => <div key={label} className="grid grid-cols-[8rem,1fr] gap-3 px-4 py-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className={label === 'Cena' || label === 'Zadatek' ? 'text-primary' : ''}>{value}</dd></div>)}
    </dl>
    <p role="status" data-tone={status.tone} className={`flex items-start gap-2 text-sm ${status.tone === 'warn' ? 'text-destructive' : 'text-muted-foreground'}`}><StatusIcon size={16} className={`mt-0.5 shrink-0 ${status.tone === 'pending' ? 'animate-spin' : ''}`} />{status.text}</p>
    {onMine ? <Button onClick={onMine}><CalendarDays /> Moje wizyty</Button> : <Button asChild><Link to="/bookings?view=mine"><CalendarDays /> Moje wizyty</Link></Button>}
  </section>;
}
