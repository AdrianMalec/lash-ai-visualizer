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
- Klucz Google AI Studio (Gemini): https://aistudio.google.com/apikey – do wizualizacji i dopasowania salonów
- Opcjonalnie: konto Stripe w trybie testowym (płatności), klient OAuth Google (logowanie przez Google)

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
- potwierdzanie e-maili przy rejestracji – wiadomości trafiają do Mailpit (http://127.0.0.1:54324), nic nie jest wysyłane na zewnątrz,
- funkcje `lash-tryon` i `verify-nip` bez weryfikacji JWT przez bramkę (same sprawdzają token).

Zatrzymanie: `npm run db:stop` (dane zostają w wolumenach Dockera). Pełne wyczyszczenie bazy: `npx supabase stop --no-backup`, potem ponownie `db:start` i `db:migrate`.

## 3. Migracje bazy danych

Migracje są w `drizzle/migrations` (0000 → 0008) i są wykonywane przez drizzle-kit:

```bash
npm run db:migrate    # = drizzle-kit migrate
```

Bez ustawionej zmiennej `DATABASE_URL` drizzle-kit łączy się z lokalną bazą `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (patrz `drizzle.config.ts`). drizzle-kit zapisuje wykonane migracje w tabeli `drizzle.__drizzle_migrations`, więc ponowne uruchomienie wykonuje tylko nowe pliki.

Komunikat `NOTICE … trigger "sync_salon_client_on_appointment" … does not exist, skipping` przy pierwszym uruchomieniu jest oczekiwany (migracja 0008 usuwa wyzwalacz warunkowo przed jego utworzeniem).

### Pierwszy administrator

Nowe konta czekają na akceptację administratora. Pierwszego administratora nadaje się ręcznie, np. w Studio (http://127.0.0.1:54323 → SQL Editor) albo `psql`:

```sql
insert into public.user_roles (user_id, role) values ('<uuid użytkownika>', 'admin');
update public.profiles set status = 'approved' where id = '<uuid użytkownika>';
```

UUID użytkownika jest w Studio → Authentication → Users. Wcześniej trzeba potwierdzić e-mail linkiem z Mailpit.

## 4. Funkcje serwerowe

```bash
cp supabase/functions/.env.example supabase/functions/.env
# uzupełnij GEMINI_API_KEY (i opcjonalnie STRIPE_SECRET_KEY)
npm run functions:serve   # = supabase functions serve --env-file supabase/functions/.env
```

Polecenie działa w pierwszym planie i przeładowuje funkcje po zmianie plików – najlepiej uruchomić je w osobnym terminalu.

| Sekret | Używany przez |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | wszystkie funkcje (Supabase CLI ustawia je automatycznie) |
| `GEMINI_API_KEY` | `lash-tryon` (edycja zdjęcia), `match-salons` (porównanie z portfolio) |
| `GEMINI_IMAGE_MODEL`, `GEMINI_IMAGE_MODEL_PRO`, `GEMINI_MATCH_MODEL` | opcjonalna zmiana modeli (domyślne: `gemini-3.1-flash-image`, `gemini-3-pro-image`, `gemini-3.6-flash`) |
| `STRIPE_SECRET_KEY` | `create-payment`, `verify-payment`, `create-checkout`, `check-subscription`, `customer-portal` |

Funkcje AI wywołują bezpośrednio `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` z nagłówkiem `x-goog-api-key`. `match-salons` pobiera zdjęcia portfolio z podpisanych adresów Storage i wysyła je do Gemini razem z wizualizacją; odpowiedź jest wymuszana jako JSON zgodny ze schematem i dodatkowo sprawdzana biblioteką zod.

Identyfikatory produktów i cen Stripe są w `supabase/functions/_shared/payment-config.ts` – przy własnym koncie Stripe trzeba je podmienić.

## 5. Frontend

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

## 6. Logowanie przez Google / Apple (opcjonalnie)

Przyciski „Kontynuuj z Google / Apple” korzystają bezpośrednio z Supabase Auth (`supabase.auth.signInWithOAuth`). Lokalnie logowanie przez Google wymaga:

1. Klienta OAuth w Google Cloud Console z adresem przekierowania `http://127.0.0.1:54321/auth/v1/callback`.
2. `cp supabase/.env.example supabase/.env` i wpisania identyfikatora oraz sekretu klienta.
3. Ustawienia `enabled = true` w sekcji `[auth.external.google]` w `supabase/config.toml` i ponownego `npm run db:stop && npm run db:start`.

Apple konfiguruje się analogicznie (`[auth.external.apple]`). Bez tej konfiguracji działa logowanie e-mailem i hasłem.

## 7. Build produkcyjny i wdrożenie do chmury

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
npx supabase secrets set GEMINI_API_KEY=... STRIPE_SECRET_KEY=...
```

Bucket `salon-media` w chmurze tworzy się w Storage ręcznie (publiczny odczyt) albo przez `npx supabase seed buckets --remote` (na podstawie `config.toml`).

## Uwaga o historii repozytorium

Do grudnia 2026 plik `.env` był śledzony w repozytorium. Zawierał wyłącznie adres projektu i **publiczny** klucz Supabase (ten sam, który i tak jest widoczny w kodzie strony), a nie klucze tajne. Plik został usunięty z repozytorium i dodany do `.gitignore`; pozostaje widoczny w historii commitów, której celowo nie przepisywano.
