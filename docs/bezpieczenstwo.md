# Bezpieczeństwo i ochrona danych

Opis dotyczy stanu kodu z grudnia 2026. Każdy punkt wskazuje miejsce realizacji.

## Role i uprawnienia

Rola wynika z dwóch źródeł: `profiles.account_type` (`user` – klientka, `salon`) z `profiles.status` (`pending`, `approved`, `rejected`) oraz tabeli `user_roles` (rola `admin`).

| Operacja | Gość | Klientka | Salon (approved) | Administrator |
|---|---|---|---|---|
| Strona główna, galeria, lista i profile salonów | ✓ | ✓ | ✓ | ✓ |
| Rejestracja, sprawdzenie NIP | ✓ | – | – | – |
| Wizualizacja AI (`lash-tryon`), zapis i porównanie wizualizacji | – | ✓ (kredyty) | ✓ (kredyty) | ✓ |
| Dopasowanie salonów (`match-salons`) | – | ✓ | ✓ | ✓ |
| Rezerwacja, anulowanie, zmiana terminu własnej wizyty | – | ✓ | – | – |
| Zakup pakietu AI, zadatek | – | ✓ | – | – |
| Panel salonu: kalendarz, usługi, pracownicy, portfolio, godziny, karty klientek, zgody, iCal, abonament | – | – | ✓ (tylko własny salon) | odczyt/zapis wszystkich |
| Panel `/admin`: akceptacja, odrzucenie, usunięcie kont, nadanie roli | – | – | – | ✓ |

Konto salonu ze statusem `pending` lub `rejected` jest zablokowane w interfejsie przez `ApprovalGuard.tsx`, ale właściwa blokada jest w bazie: `owns_salon()` wymaga zaakceptowanego właściciela.

## Warstwy zabezpieczeń

```mermaid
flowchart LR
  U[Przeglądarka<br/>klucz publiczny + JWT] --> G{Supabase API}
  G --> RLS[RLS<br/>has_role, owns_salon, auth.uid]
  G --> RPC[RPC SECURITY DEFINER<br/>jawne sprawdzenie auth.uid i własności]
  U --> EF[Edge Functions<br/>getUser token, zod, sprawdzenie roli/własności]
  EF -->|service role, po autoryzacji| DB[(PostgreSQL)]
  RLS --> DB
  RPC --> DB
  DB --> TR[Triggery i CHECK<br/>kolizje, expires_at, limity]
```

### 1. Row Level Security

RLS jest włączone na wszystkich tabelach w schemacie `public`. Funkcje pomocnicze używane w politykach:

- `has_role(user_id, role)` – czy użytkownik ma rolę (np. `admin`),
- `owns_salon(salon_id)` – czy zalogowany użytkownik jest **zaakceptowanym** właścicielem salonu.

| Tabela | Odczyt | Zapis |
|---|---|---|
| `lash_styles`, `salons`, `salon_photos`, `salon_employees`, `salon_services`, `salon_booking_hours` | wszyscy | właściciel salonu lub admin |
| `profiles`, `ai_wallets`, `payment_orders` | właściciel rekordu lub admin | funkcje serwerowe / RPC |
| `appointments` | właściciel salonu lub admin; klientka przez RPC `my_appointments` | właściciel salonu; klientka przez RPC |
| `salon_clients`, `lash_mappings`, `health_consents`, `calendar_connections`, `external_busy_blocks`, `salon_subscriptions` | właściciel salonu lub admin | właściciel salonu lub admin / funkcje serwerowe |
| `salon_reviews` | wszyscy | tylko RPC `submit_review` |
| `client_visualizations` + pliki w buckecie `client-visualizations` | tylko właścicielka i tylko przed `expires_at` | właścicielka (zapis, usuwanie we własnym folderze `<user_id>/`) |
| `salon_photo_lash_profiles` | tylko `service_role` | tylko `service_role` |

Szczegóły polityk: migracje `0000`–`0012` w `drizzle/migrations`.

### 2. Funkcje `SECURITY DEFINER`

Operacje, które wymagają dostępu szerszego niż uprawnienia jednej roli, są funkcjami SQL z ustawionym `search_path` i jawnym sprawdzeniem `auth.uid()`:

- `booking_slots` zwraca tylko wolne terminy, bez danych innych klientek,
- `book_appointment_v2`, `cancel_my_appointment` działają tylko na wizytach z `client_id = auth.uid()`,
- `consume_ai_credit`, `claim_paid_ai_pack`, `finalize_paid_booking` są idempotentne i sprawdzają właściciela zamówienia,
- `submit_review` przyjmuje opinię tylko do zrealizowanej wizyty klientki, jedną na wizytę.

### 3. Funkcje serwerowe

Funkcje mają `verify_jwt = false` w `supabase/config.toml`, bo same sprawdzają token przez `auth.getUser(token)` (wyjątki: `verify-nip` – publiczna, używana przy rejestracji; `calendar-feed` – dostęp przez losowy `feed_token` UUID w adresie). Każda funkcja dodatkowo sprawdza uprawnienie do zasobu:

| Funkcja | Kontrola |
|---|---|
| `admin-users` | wpis `admin` w `user_roles` |
| `send-booking-confirmation` | wizyta musi mieć `client_id` wywołującej osoby |
| `notify-appointment-change` | wywołujący musi być właścicielem salonu wizyty |
| `verify-payment` | zamówienie musi należeć do wywołującej osoby; sesja musi pasować do `PAYMENTS_MODE` (`cs_mock_…` tylko w trybie `mock`) |
| `match-salons` | ścieżka zdjęcia musi być w folderze właściciela salonu w buckecie `salon-media` (`portfolioPath()` – odrzuca obce foldery, inne buckety, `..`) |
| `calendar-sync` | właściciel salonu; adres tylko HTTPS z domen Google, Microsoft, iCloud (`allowedCalendarUrl()` – ochrona przed SSRF) |

Dane wejściowe są walidowane biblioteką zod, a odpowiedzi modelu AI – schematem JSON i ponownie zod.

### 4. Sekrety

W przeglądarce jest tylko adres projektu i **publiczny** klucz Supabase (`VITE_SUPABASE_*`). Klucze `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, `SMTP_PASS` są wyłącznie w sekretach funkcji (`supabase/functions/.env` lokalnie, `supabase secrets set` w chmurze). Pliki `.env` są w `.gitignore`; w repozytorium są tylko `*.env.example`.

### 5. Spójność danych

- Rezerwacje: `pg_advisory_xact_lock` na salon/pracownika w RPC i trigger `validate_appointment_booking` dla wszystkich zapisów (także ręcznych wpisów salonu) – brak podwójnych rezerwacji przy równoległych żądaniach.
- Płatności: unikalny `stripe_session_id`, idempotentne zaksięgowanie zamówienia.
- E-maile: `confirmation_sent_for` zapobiega podwójnej wysyłce po odświeżeniu.
- Ograniczenia CHECK: długości tekstów, zakresy (zadatek 0–100%, mapa rzęs 4–20 mm, ocena 1–5).

### 6. Prywatność (RODO)

- Selfie nie jest zapisywane w bazie, w Storage ani w `localStorage`/`sessionStorage` (test `visualization-events.test.ts`). Zapisywany jest tylko wynik wizualizacji, przez 7 dni, widoczny wyłącznie dla właścicielki; termin ustala baza (trigger `set_visualization_expiry`), a wygasłe pliki usuwa `lash-tryon`.
- Do Google Gemini trafia zdjęcie użytkowniczki (wizualizacja) i zdjęcia portfolio (dopasowanie) – należy to ująć w polityce prywatności przy wdrożeniu.
- Logi funkcji nie zawierają obrazów, tokenów ani podpisanych URL-i.
- Zgoda zdrowotna i zgoda na publikację zdjęć są zapisywane z podpisem, wersją formularza i datą (`health_consents`).
- Dane kontaktowe klientki widzi tylko salon, u którego jest wizyta.

## Ograniczenia bezpieczeństwa

- NIP nie jest ponownie weryfikowany po stronie serwera przy `signUp` – zabezpieczeniem jest akceptacja przez administratora.
- Akceptacja salonu przypisuje istniejący rekord salonu o tej samej nazwie (patrz [architektura.md](architektura.md#znane-ograniczenia)).
- Brak limitów liczby żądań (rate limiting) w funkcjach poza limitem kredytów AI.
- Polityki RLS i funkcje SQL nie mają testów automatycznych.
