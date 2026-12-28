import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { ArrowLeft, ArrowRight, CalendarDays, Clock, MapPin, UserRound } from 'lucide-react';
import { useStyles } from '@/lib/data';

type Salon = { id: string; name: string; city: string; image_url: string | null; stylist: string };
type Details = { description: string; address: string; price: string };
type Service = { id: string; name: string; description: string; price: string; duration_min: number };
type Employee = { id: string; name: string; role: string; avatar_url: string | null };
type Photo = { id: string; url: string; caption: string; style_slug: string | null; custom_style: string };
type Hours = { weekday: number; opens_min: number; closes_min: number; enabled: boolean };

const days = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export default function SalonProfile() {
  const { id = '' } = useParams();
  const styles = useStyles();
  const [salon, setSalon] = useState<Salon | null>(null);
  const [details, setDetails] = useState<Details>({ description: '', address: '', price: '' });
  const [services, setServices] = useState<Service[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [hours, setHours] = useState<Hours[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    (async () => {
      const { data: approved, error: salonError } = await supabase.rpc('booking_salons');
      if (!active) return;
      const found = (approved ?? []).find(item => item.id === id);
      if (salonError || !found) {
        setError(salonError ? 'Nie udało się wczytać profilu salonu.' : 'Ten salon nie jest dostępny.');
        setLoading(false);
        return;
      }
      setSalon(found);
      const [detailResult, serviceResult, employeeResult, photoResult, hoursResult] = await Promise.all([
        supabase.from('salons').select('description,address,price').eq('id', id).single(),
        supabase.from('salon_services').select('id,name,description,price,duration_min').eq('salon_id', id).order('name'),
        supabase.from('salon_employees').select('id,name,role,avatar_url').eq('salon_id', id).order('name'),
        supabase.from('salon_photos').select('id,url,caption,style_slug,custom_style').eq('salon_id', id).order('created_at', { ascending: false }),
        supabase.from('salon_booking_hours').select('weekday,opens_min,closes_min,enabled').eq('salon_id', id).order('weekday'),
      ]);
      if (!active) return;
      if (detailResult.error || serviceResult.error || employeeResult.error || photoResult.error || hoursResult.error) {
        setError('Nie udało się wczytać pełnego profilu salonu. Spróbuj ponownie później.');
      } else {
        setDetails(detailResult.data);
        setServices(serviceResult.data);
        setEmployees(employeeResult.data);
        setPhotos(photoResult.data);
        setHours(hoursResult.data);
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [id]);

  const location = useMemo(() => [details.address, salon?.city].filter(Boolean).join(', '), [details.address, salon?.city]);
  const bookingPath = `/bookings?salon=${id}`;
  const photoLabel = (photo: Photo) => photo.custom_style || styles.find(style => style.slug === photo.style_slug)?.name || 'Stylizacja rzęs';

  return <main className="min-h-screen bg-background">
    <header className="border-b border-border">
      <div className="container py-5 flex items-center justify-between gap-3">
        <Link to="/" className="font-display text-2xl text-primary">LASHIQUE</Link>
        <Button asChild variant="ghost" size="sm"><Link to="/bookings"><ArrowLeft /> Wszystkie salony</Link></Button>
      </div>
    </header>
    {loading ? <div className="container py-24 text-center text-muted-foreground" role="status">Wczytujemy wizytówkę salonu…</div>
      : error || !salon ? <div className="container max-w-2xl py-24 text-center space-y-5"><h1 className="font-display text-4xl">Wizytówka niedostępna</h1><p className="text-muted-foreground">{error}</p><Button asChild><Link to="/bookings">Znajdź inny salon</Link></Button></div>
        : <>
          <section className="relative border-b border-border overflow-hidden">
            {salon.image_url && <img src={salon.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
            <div className="absolute inset-0 bg-gradient-dark opacity-80" />
            <div className="container relative py-16 md:py-24 grid lg:grid-cols-[1fr,auto] gap-8 items-end">
              <div className="max-w-3xl">
                <p className="text-xs tracking-[0.35em] uppercase text-primary">Salon stylizacji rzęs</p>
                <h1 className="font-display text-5xl md:text-7xl mt-4 break-words">{salon.name}</h1>
                <p className="mt-4 flex items-center gap-2 text-muted-foreground"><MapPin size={17} className="text-primary" />{location || salon.city || 'Lokalizacja niepodana'}</p>
                {salon.stylist && <p className="mt-2 text-sm text-muted-foreground">Zespół prowadzi {salon.stylist}</p>}
                {details.description && <p className="mt-6 max-w-2xl leading-7 text-muted-foreground">{details.description}</p>}
              </div>
              <Button asChild size="lg" className="w-full lg:w-auto"><Link to={bookingPath}><CalendarDays /> Umów wizytę <ArrowRight /></Link></Button>
            </div>
          </section>

          <div className="container py-12 md:py-16 space-y-16">
            <section aria-labelledby="services-title">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-6"><div><p className="text-xs tracking-[0.3em] uppercase text-primary">Cennik</p><h2 id="services-title" className="font-display text-4xl mt-2">Usługi salonu</h2></div>{details.price && <p className="text-gold font-display text-2xl">{details.price}</p>}</div>
              {services.length ? <div className="grid md:grid-cols-2 gap-4">{services.map(service => <article key={service.id} className="border border-border bg-card p-5 md:p-6 flex gap-5">
                <div className="min-w-0 flex-1"><h3 className="font-display text-2xl">{service.name}</h3><p className="text-xs text-muted-foreground mt-2 flex items-center gap-2"><Clock size={13} />{service.duration_min} min</p>{service.description && <p className="text-sm leading-6 text-muted-foreground mt-4">{service.description}</p>}</div>
                <div className="flex flex-col items-end justify-between gap-4 shrink-0"><p className="text-primary font-medium">{service.price || 'Cena niepodana'}</p><Button asChild size="sm" variant="outline"><Link to={bookingPath}>Wybierz</Link></Button></div>
              </article>)}</div> : <p className="text-muted-foreground border border-border p-6">Salon nie dodał jeszcze usług do rezerwacji online.</p>}
            </section>

            <section aria-labelledby="portfolio-title">
              <p className="text-xs tracking-[0.3em] uppercase text-primary">Realizacje</p><h2 id="portfolio-title" className="font-display text-4xl mt-2 mb-6">Portfolio stylistek</h2>
              {photos.length ? <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-5">{photos.map(photo => <figure key={photo.id} className="min-w-0"><img src={photo.url} alt={photo.caption || photoLabel(photo)} loading="lazy" className="aspect-square w-full object-cover border border-border" /><figcaption className="mt-2 text-xs text-muted-foreground break-words"><span className="text-primary">{photoLabel(photo)}</span>{photo.caption && ` · ${photo.caption}`}</figcaption></figure>)}</div> : <p className="text-muted-foreground border border-border p-6">Salon nie dodał jeszcze zdjęć swoich prac.</p>}
            </section>

            <section aria-labelledby="team-title">
              <p className="text-xs tracking-[0.3em] uppercase text-primary">Zespół</p><h2 id="team-title" className="font-display text-4xl mt-2 mb-6">Poznaj stylistki</h2>
              {employees.length ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{employees.map(employee => <article key={employee.id} className="border border-border bg-card p-5 flex items-center gap-4">{employee.avatar_url ? <img src={employee.avatar_url} alt={employee.name} className="w-16 h-16 rounded-full object-cover" /> : <span className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center"><UserRound className="text-primary" /></span>}<div><h3 className="font-display text-2xl">{employee.name}</h3><p className="text-sm text-muted-foreground">{employee.role}</p></div></article>)}</div> : <p className="text-muted-foreground border border-border p-6">Salon nie przedstawił jeszcze swojego zespołu.</p>}
            </section>

            <section className="grid lg:grid-cols-2 gap-8" aria-labelledby="visit-title">
              <div><p className="text-xs tracking-[0.3em] uppercase text-primary">Przed wizytą</p><h2 id="visit-title" className="font-display text-4xl mt-2 mb-6">Godziny rezerwacji</h2>
                {hours.some(row => row.enabled) ? <div className="border-y border-border">{[1,2,3,4,5,6,0].map(day => { const row = hours.find(item => item.weekday === day); return <div key={day} className="flex justify-between gap-4 py-3 border-b border-border last:border-0 text-sm"><span>{days[day]}</span><span className="text-muted-foreground">{row?.enabled ? `${time(row.opens_min)}–${time(row.closes_min)}` : 'Zamknięte'}</span></div>; })}</div> : <p className="text-muted-foreground">Aktualne godziny dostępne są podczas wyboru terminu.</p>}
              </div>
              <div><h2 className="font-display text-4xl mb-6">Jak dojechać</h2>{location ? <><div className="border border-border bg-card overflow-hidden"><iframe title={`Mapa: ${location}`} src={`https://www.google.com/maps?q=${encodeURIComponent(location)}&output=embed`} className="w-full h-64" loading="lazy" /></div><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-primary mt-4"><MapPin size={15} /> Otwórz trasę w mapach</a></> : <p className="text-muted-foreground">Salon nie dodał jeszcze dokładnego adresu.</p>}</div>
            </section>

            <section className="border border-primary/40 bg-card p-6 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6"><div><h2 className="font-display text-3xl md:text-4xl">Gotowa na nowe rzęsy?</h2><p className="text-muted-foreground mt-2">Wybierz usługę, stylistkę i wolny termin w {salon.name}.</p></div><Button asChild size="lg" className="shrink-0"><Link to={bookingPath}>Zobacz wolne terminy <ArrowRight /></Link></Button></section>
          </div>
        </>}
  </main>;
}
