# Uruchomienie i wdrożenie

Projekt nie wymaga żadnej platformy zewnętrznej do działania. Wszystkie elementy można uruchomić lokalnie:

| Element | Lokalnie | Uruchamia |
|---|---|---|
| Frontend (React + Vite) | http://localhost:8080 | `npm run dev` |
| Baza, Auth, Storage, REST | http://127.0.0.1:54321 (API), port 54322 (Postgres) | `npm run db:start` (Supabase CLI w Dockerze) |
| Studio (panel bazy) | http://127.0.0.1:54323 | `npm run db:start` |
| Podgląd e-maili (Mailpit) | http://127.0.0.1:54324 | `npm run db:start` |
| Funkcje serwerowe (Edge Functions) | http://127.0.0.1:54321/functions/v1/… | `npm run functions:serve` |
| Model AI | Google Gemini API (bezpośrednio, własny klucz) | – |

## Wymagania

- Node.js 20 lub nowszy oraz npm
- Docker Desktop (Windows / macOS) albo Docker Engine (Linux) – uruchomiony przed `npm run db:start`
- Klucz Google AI Studio (Gemini): https://aistudio.google.com/apikey – do wizualizacji i dopasowania salonów. Dopasowanie salonów (`gemini-3.6-flash`) działa na darmowym planie. Modele generujące obraz, których używa wizualizacja (`gemini-3.1-flash-image`, `gemini-3-pro-image`), mają na darmowym planie limit 0 – wizualizacja wymaga włączenia płatności (billing) dla projektu w Google AI Studio
- Opcjonalnie: konto Stripe w trybie testowym (płatności przez Stripe zamiast symulacji – rozdział 5), klient OAuth Google (logowanie przez Google)

Supabase CLI jest zależnością deweloperską projektu (`supabase` w `package.json`), więc nie trzeba go instalować osobno – skrypty npm i `npx supabase …` używają wersji z `node_modules`.

## 1. Instalacja zależności

```bash
npm install
```

## 2. Lokalny Supabase

```bash
npm run db:start      # = npx supabase start
```

Pierwsze uruchomienie pobiera obrazy Dockera (kilka minut). Na końcu CLI wypisuje adresy i klucze lokalnego środowiska; można je zobaczyć ponownie przez `npx supabase status`. Lokalne klucze są stałe i publicznie znane – służą tylko do pracy na własnym komputerze.

Konfiguracja lokalnego środowiska jest w `supabase/config.toml`:

- adres frontendu (`site_url`) i dozwolone przekierowania po logowaniu,
- bucket Storage `salon-media` (zdjęcia portfolio i pracowników) – tworzony automatycznie,
- prywatny bucket `client-visualizations` (wizualizacje klientek przechowywane 7 dni) – tworzony automatycznie (oraz przez migrację 0010),
- potwierdzanie e-maili przy rejestracji – wiadomości trafiają do Mailpit (http://127.0.0.1:54324), nic nie jest wysyłane na zewnątrz,
- funkcje `lash-tryon` i `verify-nip` bez weryfikacji JWT przez bramkę (same sprawdzają token).

Zatrzymanie: `npm run db:stop` (dane zostają w wolumenach Dockera). Pełne wyczyszczenie bazy: `npx supabase stop --no-backup`, potem ponownie `db:start` i `db:migrate`.

## 3. Migracje bazy danych

Migracje są w `drizzle/migrations` (0000 → 0012) i są wykonywane przez drizzle-kit:

```bash
npm run db:migrate    # = drizzle-kit migrate
```

Bez ustawionej zmiennej `DATABASE_URL` drizzle-kit łączy się z lokalną bazą `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (patrz `drizzle.config.ts`). drizzle-kit zapisuje wykonane migracje w tabeli `drizzle.__drizzle_migrations`, więc ponowne uruchomienie wykonuje tylko nowe pliki.

Komunikat `NOTICE … trigger "sync_salon_client_on_appointment" … does not exist, skipping` przy pierwszym uruchomieniu jest oczekiwany (migracja 0008 usuwa wyzwalacz warunkowo przed jego utworzeniem).

### Przykładowe dane (salony i klientka testowa)

```bash
npm run db:seed       # = node scripts/seed-salons.mjs
```

Skrypt korzysta z kluczy z `npx supabase status`, więc wystarczy działający `npm run db:start` i wgrane migracje. Można go uruchamiać wielokrotnie – nie tworzy duplikatów i przywraca hasła testowe. Zakłada:

- 6 stylizacji w słowniku `lash_styles` (classic, volume, cateye, doll, fox, wet) – potrzebne do trybu „Gotowe stylizacje”,
- 8 zaakceptowanych salonów w różnych miastach, z potwierdzonym e-mailem, aktywnym abonamentem, okładką, 4–5 zdjęciami portfolio (w `salon-media`, więc działa dopasowanie salonów), ofertą 5–7 usług z cenami, zespołem i godzinami rezerwacji (pon–pt 9–18, sob 10–15),
- konto klientki z 20 wizualizacjami.

Salony są widoczne na stronie głównej w sekcji „Salony” (także przed zatwierdzeniem wizualizacji), w `/bookings` i na wizytówkach `/salon/<id>`. Zdjęcia portfolio do seeda są w `scripts/seed-assets` – to poglądowe zdjęcia wygenerowane modelem Gemini (po 3–4 na styl: classic, volume, cateye, doll, fox, wet), a nie prawdziwe realizacje; okładki to warianty zdjęć z `src/assets`. Każdy salon ma zdjęcia w 1–2 stylach, więc dopasowanie wskazuje różne salony dla różnych wizualizacji. Pierwsze dopasowanie po seedzie trwa dłużej, bo funkcja opisuje wszystkie zdjęcia portfolio i zapisuje opisy w cache (`salon_photo_lash_profiles`). Ponowne uruchomienie podmienia zdjęcia i usługi z seeda, a zostawia to, co salon dodał ręcznie w panelu.

| Konto | E-mail | Hasło |
|---|---|---|
| Glamour Lash Studio (Warszawa) | `glamour.warszawa@example.com` | `SalonTest123!` |
| Rzęsowa Pracownia (Kraków) | `rzesowa.krakow@example.com` | `SalonTest123!` |
| Lash Atelier Gdańsk (Gdańsk, zadatek 20%) | `atelier.gdansk@example.com` | `SalonTest123!` |
| Volume Bar Wrocław (Wrocław) | `volumebar.wroclaw@example.com` | `SalonTest123!` |
| Lash & Brow Poznań (Poznań) | `beauty.poznan@example.com` | `SalonTest123!` |
| Fox Eye Studio (Łódź) | `foxeye.lodz@example.com` | `SalonTest123!` |
| Wet Look Lounge (Katowice) | `wetlook.katowice@example.com` | `SalonTest123!` |
| Doll House Lashes (Szczecin) | `dollhouse.szczecin@example.com` | `SalonTest123!` |
| Klientka testowa | `klientka@example.com` | `KlientkaTest123!` |

To wyłącznie dane testowe do lokalnej bazy – nie uruchamiaj skryptu na produkcji. Dla innej bazy ustaw `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`.

### Pierwszy administrator

Konta klientek są aktywne od razu po potwierdzeniu e-maila, a konta salonów czekają na akceptację administratora. Pierwszego administratora nadaje się skryptem – najpierw zarejestruj konto w aplikacji, potem:

```bash
npm run db:make-admin -- twoj@email.pl
```

Skrypt potwierdza e-mail, oznacza konto jako zaakceptowane i nadaje rolę `admin` (tabela `public.user_roles`). Domyślnie działa na lokalnej bazie; dla innej ustaw `DATABASE_URL`. To samo SQL-em, np. w Studio (http://127.0.0.1:54323 → SQL Editor):

```sql
update public.profiles set status = 'approved' where email = 'twoj@email.pl';
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'twoj@email.pl'
on conflict (user_id, role) do nothing;
```

Po nadaniu roli wyloguj się i zaloguj ponownie – panel administratora jest pod `/admin`.

## 4. Funkcje serwerowe

```bash
cp supabase/functions/.env.example supabase/functions/.env
# uzupełnij GEMINI_API_KEY (płatności domyślnie działają jako symulacja, PAYMENTS_MODE=mock)
npm run functions:serve   # = supabase functions serve --env-file supabase/functions/.env
```

Polecenie działa w pierwszym planie i przeładowuje funkcje po zmianie plików – najlepiej uruchomić je w osobnym terminalu.

| Sekret | Używany przez |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | wszystkie funkcje (Supabase CLI ustawia je automatycznie) |
| `GEMINI_API_KEY` | `lash-tryon` (edycja zdjęcia), `match-salons` (porównanie z portfolio) |
| `GEMINI_IMAGE_MODEL`, `GEMINI_IMAGE_MODEL_PRO`, `GEMINI_MATCH_MODEL` | opcjonalna zmiana modeli (domyślne: `gemini-3.1-flash-image`, `gemini-3-pro-image`, `gemini-3.6-flash`) |
| `PAYMENTS_MODE` | `mock` (domyślnie) albo `stripe` – patrz rozdział 5; używany przez `create-payment`, `verify-payment`, `create-checkout`, `check-subscription`, `customer-portal` |
| `STRIPE_SECRET_KEY` | te same funkcje, tylko przy `PAYMENTS_MODE=stripe` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `SMTP_FROM` | `send-booking-confirmation` (e-mail z potwierdzeniem wizyty) i `notify-appointment-change` (e-mail o odwołaniu lub przeniesieniu wizyty przez salon); puste = lokalny Mailpit – patrz niżej |

Jeśli klucz nie ma dostępu do modelu obrazu (darmowy plan), `lash-tryon` zwraca komunikat „Model … nie jest dostępny dla tego klucza Gemini (limit 0 na darmowym planie)” i oddaje pobrany kredyt wizualizacji.

Funkcje AI wywołują bezpośrednio `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` z nagłówkiem `x-goog-api-key`. `match-salons` pobiera zdjęcia portfolio z podpisanych adresów Storage i wysyła je do Gemini razem z wizualizacją; odpowiedź jest wymuszana jako JSON zgodny ze schematem i dodatkowo sprawdzana biblioteką zod.

### E-mail z potwierdzeniem wizyty

Po potwierdzeniu rezerwacji (albo po opłaceniu zadatku) aplikacja pokazuje podsumowanie wizyty – salon, usługę, termin, cenę i zadatek – i wywołuje funkcję `send-booking-confirmation`. Funkcja wysyła przez SMTP dwa maile: potwierdzenie do klientki (na adres jej konta) i powiadomienie do salonu (na adres konta właściciela salonu). Po zmianie terminu oba maile idą ponownie, a odświeżenie strony nie wysyła ich drugi raz (kolumna `appointments.confirmation_sent_for`, migracja 0011).

Gdy salon w swoim kalendarzu odwoła wizytę z rezerwacji online albo przeniesie ją na inną godzinę, panel wywołuje funkcję `notify-appointment-change`, która wysyła klientce e-mail o odwołaniu lub o nowym terminie (z poprzednią godziną). Funkcję może wywołać tylko właściciel salonu, do którego należy wizyta.

Lokalnie nic nie trzeba ustawiać: przy pustych `SMTP_*` funkcja łączy się z Mailpitem z `npm run db:start` (w sieci Dockera `inbucket:1025`), a wiadomości widać na http://127.0.0.1:54324. Port SMTP Mailpita jest też wystawiony na komputer jako 54325 (`[local_smtp]` w `config.toml`).

Prawdziwy serwer pocztowy ustawia się w `supabase/functions/.env` (lokalnie) albo przez `npx supabase secrets set` (w chmurze), np.:

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=465            # 465 = SSL od początku; 587 = STARTTLS
SMTP_USER=rezerwacje@example.com
SMTP_PASS=haslo-aplikacji
SMTP_FROM="LASHIQUE <rezerwacje@example.com>"
```

Funkcje w chmurze Supabase nie mogą łączyć się na porty 25 i 587 – tam użyj portu 465. Jeśli mail się nie wyśle, wizyta i tak jest zapisana, a ekran podsumowania pokazuje ostrzeżenie; przyczynę widać w logu `npm run functions:serve` („Booking email failed …”).

## 5. Płatności: symulacja albo Stripe w trybie testowym

Tryb płatności wybiera zmienna `PAYMENTS_MODE` w `supabase/functions/.env`. Po jej zmianie trzeba zatrzymać (Ctrl+C) i ponownie uruchomić `npm run functions:serve`, bo plik `.env` jest czytany przy starcie.

| | `PAYMENTS_MODE=mock` (domyślnie) | `PAYMENTS_MODE=stripe` |
|---|---|---|
| Konto zewnętrzne | niepotrzebne | darmowe konto Stripe, klucz testowy `sk_test_…` |
| Co widzi użytkownik | symulowaną bramkę `/mock-checkout` (karta albo BLIK, „Zapłać” lub „Anuluj i wróć”), potem ekran potwierdzenia z dopiskiem „Płatność symulowana” | formularz Stripe Checkout, płatność kartą testową |
| Zadatek za wizytę, pakiet AI | zamówienie w `payment_orders` od razu oznaczone jako opłacone, wizyta lub kredyty dodane tak jak po prawdziwej płatności | jak obok, po potwierdzeniu płatności przez Stripe |
| Abonament salonu | „Wykup abonament” prowadzi do symulowanej bramki, a po zapłacie ustawia status „Aktywny” na 30 dni; przycisk „Anuluj abonament (symulacja)” go anuluje | Checkout w trybie subskrypcji z okresem próbnym; „Zarządzaj abonamentem” otwiera portal klienta Stripe |

Pusta lub brakująca zmienna oznacza `mock`. Literówka (np. `strpie`) jest błędem, a nie cichym przełączeniem trybu. Symulowane płatności mają identyfikator `cs_mock_…`; w trybie `stripe` funkcja `verify-payment` ich nie przyjmuje, a w trybie `mock` nie uznaje prawdziwych sesji Stripe za opłacone.

### Symulowana bramka (`PAYMENTS_MODE=mock`)

Strona `/mock-checkout` wygląda jak bramka płatności, ale niczego nie wysyła na zewnątrz. Przyjmuje:

| Metoda | Dane | Wynik |
|---|---|---|
| Karta | `4242 4242 4242 4242` | płatność udana |
| Karta | `4000 0000 0000 0002` | „Bank odrzucił płatność” |
| Karta | `4000 0000 0000 9995` | „Brak wystarczających środków” |
| BLIK | dowolne 6 cyfr | płatność udana (po chwili „potwierdzenia w aplikacji banku”) |
| BLIK | `000000` | kod odrzucony |

Dla karty: dowolna przyszła data ważności (MM/RR), dowolne 3 cyfry CVC i imię i nazwisko. Karty testowe można wstawić jednym kliknięciem z listy „Karty testowe” pod formularzem. „Anuluj i wróć” kończy płatność bez pobrania – zamówienie zostaje nieopłacone.

### Stripe w trybie testowym krok po kroku

1. Załóż darmowe konto na https://dashboard.stripe.com/register (nie trzeba podawać danych firmy ani konta bankowego, żeby korzystać z trybu testowego).
2. W panelu Stripe upewnij się, że włączony jest **Test mode** (przełącznik albo baner „Test mode” / „Sandbox” u góry).
3. Wejdź w **Developers → API keys** (https://dashboard.stripe.com/test/apikeys) i skopiuj **Secret key** zaczynający się od `sk_test_`.
4. W `supabase/functions/.env` ustaw:

   ```bash
   PAYMENTS_MODE=stripe
   STRIPE_SECRET_KEY=sk_test_...
   ```

5. Uruchom ponownie `npm run functions:serve`.
6. Opcjonalnie, dla przycisku „Zarządzaj abonamentem”: w panelu Stripe **Settings → Billing → Customer portal** (https://dashboard.stripe.com/test/settings/billing/portal) kliknij **Activate test link** / zapisz ustawienia. Bez tego portal klienta zwróci błąd.

Produktów ani cen nie trzeba zakładać w panelu Stripe: funkcje przekazują kwotę i nazwę bezpośrednio przy tworzeniu sesji Checkout (`price_data` w `supabase/functions/_shared/payment-config.ts`), więc działa to z każdym kontem.

### Karty testowe

Na stronie Stripe Checkout wpisz dowolny e-mail, imię i nazwisko oraz:

| Numer karty | Wynik |
|---|---|
| `4242 4242 4242 4242` | płatność udana |
| `4000 0025 0000 3155` | wymaga potwierdzenia 3D Secure (w oknie testowym kliknij „Complete”) |
| `4000 0000 0000 9995` | odmowa – brak środków |

Data ważności: dowolna przyszła (np. `12/34`), CVC: dowolne 3 cyfry (np. `123`), kod pocztowy: dowolny. Pełna lista: https://docs.stripe.com/testing.

### Gdy pojawia się „Nie udało się otworzyć płatności”

Aplikacja pokazuje teraz przy tym komunikacie nazwę funkcji i status HTTP. Najczęstsze przyczyny:

- „Brak połączenia z funkcją …” – nie działa `npm run functions:serve` (albo nie ma pliku `supabase/functions/.env`, bez którego polecenie się nie uruchamia).
- „HTTP 404” – serwer funkcji działa ze starą wersją kodu; zatrzymaj go (Ctrl+C) i uruchom ponownie.
- „HTTP 500/503, Function failed to start” – funkcja nie wystartowała; przyczyna jest w terminalu z `functions:serve`.

Po płatności Stripe wraca na `http://localhost:8080/payment?session_id=…` (zadatek, pakiet AI) albo `/salon?subscription=success` (abonament), gdzie aplikacja sprawdza płatność. Wpłaty widać w panelu Stripe w **Payments** i **Customers** (w trybie testowym). Klucz `sk_test_…` nigdy nie pobiera prawdziwych pieniędzy.

## 6. Frontend

```bash
cp .env.example .env
npm run dev          # http://localhost:8080
```

`.env.example` zawiera adres i publiczny klucz lokalnego Supabase, więc dla środowiska lokalnego nie trzeba nic zmieniać. Zmienne w `.env` są publiczne – trafiają do kodu w przeglądarce:

| Zmienna | Lokalnie | W chmurze |
|---|---|---|
| `VITE_SUPABASE_URL` | `http://127.0.0.1:54321` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` z `npx supabase status` | Supabase → Project Settings → API → klucz publiczny |

Plik `.env` jest w `.gitignore` i nie powinien trafiać do repozytorium.

## 7. Rejestracja i logowanie salonów

Działają lokalnie tak samo jak wcześniej. Potrzebne są uruchomione: `npm run db:start`, `npm run functions:serve` i `npm run dev`.

1. Na stronie logowania wybierz „Zarejestruj salon (wymagany NIP)”, wpisz e-mail, hasło i NIP, kliknij „Sprawdź”. Najpierw sprawdzana jest suma kontrolna NIP, potem funkcja `verify-nip` szuka firmy w wykazie podatników VAT Ministerstwa Finansów (`wl-api.mf.gov.pl`, bez klucza API) i uzupełnia nazwę firmy. Zachowanie przy braku dostępu do wykazu ustawia `NIP_VERIFY_MODE` w `supabase/functions/.env`: `auto` (domyślnie – gdy wykaz nie odpowiada, wystarcza poprawna suma kontrolna), `registry` (tylko wykaz) albo `offline` (tylko suma kontrolna). Jeśli `npm run functions:serve` nie działa, w trybie `npm run dev` formularz też przyjmie NIP z poprawną sumą kontrolną i pokaże to w komunikacie. Konto salonu i tak wymaga akceptacji administratora, który widzi NIP w panelu `/admin`.
2. Po kliknięciu „Zarejestruj salon” Supabase wysyła e-mail z potwierdzeniem. Lokalnie trafia on do Mailpit (http://127.0.0.1:54324): otwórz wiadomość i kliknij link.
3. Administrator akceptuje konto salonu w panelu `/admin` (funkcja `admin-users`). Konta klientek nie wymagają akceptacji. Przy akceptacji konta salonu tworzy się wpis w tabeli `salons` powiązany z właścicielem. Pierwszego administratora nadaje się SQL-em (rozdział 3).
4. Salon loguje się e-mailem i hasłem albo przez Google i ma dostęp do panelu `/salon`.

Bez panelu administratora salon można zaakceptować SQL-em (to samo robi funkcja `admin-users`):

```sql
update public.profiles set status = 'approved' where email = '<e-mail salonu>';
insert into public.salons (name, city, rating, portfolio, owner_id)
select company_name, coalesce(city, ''), 5, '{}', id from public.profiles where email = '<e-mail salonu>';
```

Konto salonu zakłada się formularzem z NIP-em. Przycisk „Kontynuuj z Google” przy pierwszym logowaniu tworzy konto klientki, tak jak wcześniej (Google nie przekazuje danych firmy). Salon zarejestrowany formularzem może potem logować się przez Google, jeśli konto Google ma ten sam adres e-mail – Supabase łączy wtedy oba sposoby logowania w jedno konto.

## 8. Logowanie przez Google

Logowanie przez Google obsługuje bezpośrednio Supabase Auth (`supabase.auth.signInWithOAuth`). Dostawca jest włączony w `supabase/config.toml` (`[auth.external.google]`), a dane klienta OAuth czyta ze zmiennych środowiskowych. Bez nich Supabase uruchamia się normalnie, ale przycisk Google zwróci błąd od Google.

### Klient OAuth w Google Cloud

1. Wejdź na https://console.cloud.google.com/ i utwórz projekt (np. „Lashique local”) albo wybierz istniejący.
2. **APIs & Services → OAuth consent screen** (w nowym interfejsie: **Google Auth Platform → Branding / Audience**):
   - typ użytkowników **External**, nazwa aplikacji, e-mail kontaktowy,
   - zakresy: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (podstawowe, nie wymagają weryfikacji przez Google),
   - dopóki aplikacja jest w trybie **Testing**, dodaj w **Test users** adresy Google, którymi będziesz się logować.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** (w nowym interfejsie: **Google Auth Platform → Clients → Create client**):
   - Application type: **Web application**,
   - **Authorized JavaScript origins**: `http://localhost:8080` i `http://127.0.0.1:8080`,
   - **Authorized redirect URIs**: `http://127.0.0.1:54321/auth/v1/callback` (adres lokalnego Supabase, nie frontendu).
4. Skopiuj **Client ID** i **Client secret**.

### Konfiguracja lokalna

```bash
cp supabase/.env.example supabase/.env
# wpisz SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID i SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET
npm run db:stop && npm run db:start    # Supabase CLI czyta supabase/.env przy starcie
```

Po zalogowaniu Google przekierowuje do `http://127.0.0.1:54321/auth/v1/callback`, a Supabase z powrotem do `http://localhost:8080/auth` (adres jest na liście `additional_redirect_urls` w `config.toml`), skąd aplikacja przenosi zalogowaną osobę dalej.

Przy wdrożeniu do chmury ten sam klient OAuth dostaje dodatkowy redirect URI `https://<project-id>.supabase.co/auth/v1/callback`, a identyfikator i sekret wpisuje się w Supabase → Authentication → Sign In / Providers → Google.

### Apple

Przycisk „Kontynuuj z Apple” wymaga płatnego konta Apple Developer i adresu HTTPS, więc lokalnie nie jest skonfigurowany i zwraca błąd „provider is not enabled”. W chmurze konfiguruje się go w Supabase → Authentication → Providers → Apple.

## 9. Build produkcyjny i wdrożenie do chmury

```bash
npm run build      # wynik w dist/
npm run preview    # podgląd builda
```

`dist/` to statyczne pliki, które można umieścić na dowolnym hostingu SPA (z przekierowaniem wszystkich ścieżek na `index.html`).

Wdrożenie backendu do własnego projektu Supabase w chmurze:

```bash
npx supabase login
npx supabase link --project-ref <project-id>
DATABASE_URL="<connection string z Project Settings → Database>" npm run db:migrate
npx supabase functions deploy
npx supabase secrets set GEMINI_API_KEY=... PAYMENTS_MODE=stripe STRIPE_SECRET_KEY=...
npx supabase secrets set SMTP_HOST=... SMTP_PORT=465 SMTP_USER=... SMTP_PASS=... SMTP_FROM=...
```

Bucket `salon-media` w chmurze tworzy się w Storage ręcznie (publiczny odczyt) albo przez `npx supabase seed buckets --remote` (na podstawie `config.toml`).

## Uwaga o historii repozytorium

Do grudnia 2026 plik `.env` był śledzony w repozytorium. Zawierał wyłącznie adres projektu i **publiczny** klucz Supabase (ten sam, który i tak jest widoczny w kodzie strony), a nie klucze tajne. Plik został usunięty z repozytorium i dodany do `.gitignore`; pozostaje widoczny w historii commitów, której celowo nie przepisywano.
