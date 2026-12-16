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

Migracje są w `drizzle/migrations` (0000 → 0009) i są wykonywane przez drizzle-kit:

```bash
npm run db:migrate    # = drizzle-kit migrate
```

Bez ustawionej zmiennej `DATABASE_URL` drizzle-kit łączy się z lokalną bazą `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (patrz `drizzle.config.ts`). drizzle-kit zapisuje wykonane migracje w tabeli `drizzle.__drizzle_migrations`, więc ponowne uruchomienie wykonuje tylko nowe pliki.

Komunikat `NOTICE … trigger "sync_salon_client_on_appointment" … does not exist, skipping` przy pierwszym uruchomieniu jest oczekiwany (migracja 0008 usuwa wyzwalacz warunkowo przed jego utworzeniem).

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

Jeśli klucz nie ma dostępu do modelu obrazu (darmowy plan), `lash-tryon` zwraca komunikat „Model … nie jest dostępny dla tego klucza Gemini (limit 0 na darmowym planie)” i oddaje pobrany kredyt wizualizacji.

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

## 6. Rejestracja i logowanie salonów

Działają lokalnie tak samo jak wcześniej. Potrzebne są uruchomione: `npm run db:start`, `npm run functions:serve` i `npm run dev`.

1. Na stronie logowania wybierz „Zarejestruj salon (wymagany NIP)”, wpisz e-mail, hasło i NIP, kliknij „Sprawdź”. Funkcja `verify-nip` sprawdza NIP w wykazie podatników VAT Ministerstwa Finansów (`wl-api.mf.gov.pl`), więc komputer musi mieć dostęp do internetu, a `functions:serve` musi działać. Nazwa firmy uzupełnia się z rejestru.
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

## 7. Logowanie przez Google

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

## 8. Build produkcyjny i wdrożenie do chmury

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
