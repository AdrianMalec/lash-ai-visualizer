# Architektura systemu

Stan na grudzień 2026 (main po PR 14). Diagramy są zapisane w Mermaid i renderują się bezpośrednio na GitHubie.

## Widok ogólny

System składa się z aplikacji SPA w przeglądarce oraz backendu w modelu BaaS (Supabase). Logika wymagająca sekretów lub usług zewnętrznych działa w funkcjach brzegowych (Edge Functions, Deno). Reguły dostępu do danych i kluczowa logika rezerwacji są zaimplementowane w samej bazie PostgreSQL (RLS, funkcje i triggery).

```mermaid
flowchart TB
  subgraph Przegladarka[Przeglądarka]
    SPA[SPA React + TypeScript<br/>Vite, Tailwind, shadcn/ui]
  end

  subgraph Supabase
    AUTH[Auth<br/>konta, JWT]
    DB[(PostgreSQL<br/>RLS, RPC, triggery)]
    ST[(Storage<br/>salon-media - publiczny<br/>client-visualizations - prywatny)]
    subgraph EF[Edge Functions - Deno]
      TRY[lash-tryon]
      MATCH[match-salons]
      PAY[create-payment<br/>verify-payment]
      SUB[create-checkout<br/>check-subscription<br/>customer-portal]
      MAIL[send-booking-confirmation<br/>notify-appointment-change]
      CAL[calendar-sync<br/>calendar-feed]
      ADM[admin-users]
      NIP[verify-nip]
    end
  end

  GEM[[Google Gemini API]]
  STRIPE[[Stripe<br/>lub symulacja PAYMENTS_MODE=mock]]
  MF[[Wykaz podatników VAT MF]]
  ICS[[Google / Outlook / iCloud<br/>kalendarze ICS]]
  SMTP[[Serwer SMTP<br/>lokalnie Mailpit]]

  SPA -- "supabase-js (klucz publiczny + JWT)" --> AUTH
  SPA -- "zapytania i RPC" --> DB
  SPA -- "upload zdjęć, zapis wizualizacji" --> ST
  SPA -- "functions.invoke" --> EF

  TRY --> GEM
  MATCH --> GEM
  MATCH --> ST
  PAY --> STRIPE
  SUB --> STRIPE
  NIP --> MF
  CAL --> ICS
  MAIL --> SMTP
  EF -- "JWT użytkownika lub service role" --> DB
```

## Stos technologiczny i uzasadnienie

| Element | Technologia | Dlaczego |
|---|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), React Router, TanStack Query | Typowanie statyczne całego frontendu, gotowe dostępne komponenty, szybki serwer deweloperski. |
| Backend | Supabase: PostgreSQL, Auth, Storage, Edge Functions (Deno) | Jeden produkt daje bazę, uwierzytelnianie i pliki; reguły dostępu są w bazie (RLS), więc nie trzeba pisać osobnego API do każdej tabeli. Całość da się uruchomić lokalnie w Dockerze (`supabase start`). |
| AI | Google Gemini API (generowanie obrazu, model multimodalny) | Jeden dostawca do edycji obrazu i do porównywania zdjęć; wymuszanie odpowiedzi JSON zgodnej ze schematem. |
| Płatności | Stripe Checkout albo symulowana bramka | Stripe nie wymaga przechowywania danych kart; tryb `mock` pozwala pokazać pełny przepływ bez konta Stripe. |
| E-mail | SMTP (biblioteka w funkcjach Deno), lokalnie Mailpit | Brak zależności od zewnętrznego dostawcy w środowisku lokalnym. |
| Migracje | Pliki SQL w `drizzle/migrations` uruchamiane przez drizzle-kit | Schemat, RLS i funkcje SQL są wersjonowane razem z kodem. |
| Testy | Vitest + Testing Library (jsdom) | Ten sam ekosystem co Vite; testy importują moduły funkcji Deno. |

## Warstwy w kodzie

| Warstwa | Katalog | Odpowiedzialność |
|---|---|---|
| Widoki | `src/pages` | Routing (`App.tsx`): `/`, `/auth`, `/reset-password`, `/visualizations`, `/bookings`, `/payment`, `/mock-checkout`, `/salon`, `/salon/:id`, `/admin`. |
| Komponenty | `src/components` | Elementy interfejsu, w tym `Scanner` (wizualizacja), `Salons` (dopasowanie), `SalonDirectory`, `BookingSummary`, `ClientCards`, `SignaturePad`, `CalendarSync`, `SalonPayments`, `ApprovalGuard`. |
| Logika domenowa | `src/lib`, `supabase/functions/match-salons/matching.ts`, `calendar-sync/ical.ts`, `verify-nip/nip.ts`, `_shared/*.ts` | Czyste funkcje bez zależności od UI i sieci – testowane jednostkowo. Część jest współdzielona przez frontend i funkcje serwerowe (np. `validNip`, cennik). |
| Integracja | `src/integrations/supabase` | Klient Supabase i wygenerowane typy tabel. |
| Funkcje serwerowe | `supabase/functions` | 13 funkcji: AI, płatności, e-mail, administracja kontami, kalendarze, weryfikacja NIP. |
| Baza danych | `drizzle/migrations` (0000–0012) | Schemat, polityki RLS, funkcje RPC (`booking_slots`, `book_appointment_v2`, `consume_ai_credit`, `finalize_paid_booking`, `submit_review`, ...), triggery. |

### Funkcje serwerowe

| Funkcja | Kto wywołuje | Co robi | Usługa zewnętrzna |
|---|---|---|---|
| `lash-tryon` | zalogowana klientka | pobiera kredyt AI, edytuje rzęsy na zdjęciu, zwraca kredyt przy błędzie, usuwa wygasłe wizualizacje | Gemini (obraz) |
| `match-salons` | zalogowana klientka | profil rzęs, shortlista, porównanie wizualne z portfolio, ranking | Gemini (multimodalny) |
| `create-payment`, `verify-payment` | zalogowana klientka | zamówienie zadatku lub pakietu AI, potwierdzenie płatności, utworzenie wizyty / dopisanie kredytów | Stripe lub symulacja |
| `create-checkout`, `check-subscription`, `customer-portal` | właściciel salonu | abonament salonu (okres próbny 14 dni) | Stripe lub symulacja |
| `send-booking-confirmation` | klientka (po rezerwacji) | e-mail do klientki i do salonu, raz na termin | SMTP |
| `notify-appointment-change` | właściciel salonu | e-mail do klientki o odwołaniu lub przeniesieniu wizyty | SMTP |
| `calendar-sync` | właściciel salonu | pobranie ICS, rozwinięcie serii, zapis bloków zajętości | kalendarze ICS |
| `calendar-feed` | kalendarz zewnętrzny (token w adresie) | eksport wizyt salonu jako ICS | – |
| `admin-users` | administrator | lista kont, akceptacja, odrzucenie, usunięcie, nadanie roli | – |
| `verify-nip` | formularz rejestracji salonu (bez logowania) | suma kontrolna i wyszukanie w wykazie VAT, tryb `NIP_VERIFY_MODE` | API wykazu VAT MF |

## Kluczowe przepływy

### 1. Wizualizacja AI

```mermaid
sequenceDiagram
  actor K as Klientka
  participant UI as SPA (Scanner)
  participant T as lash-tryon
  participant DB as PostgreSQL
  participant AI as Gemini (model obrazu)
  participant S as Storage (client-visualizations)

  K->>UI: zdjęcie z kamery/pliku + wybór stylizacji
  UI->>UI: padToAspect(): dopełnienie do proporcji obsługiwanej przez model
  UI->>T: POST obraz, styl, parametry, aspectRatio (JWT)
  T->>DB: rpc consume_ai_credit()
  alt brak kredytów
    DB-->>T: NO_AI_CREDITS
    T-->>UI: 402 – propozycja zakupu pakietu
  else kredyt pobrany
    T->>AI: prompt "zmień tylko rzęsy" + obraz (+ zdjęcie inspiracji)
    alt błąd / limit / brak środków AI
      T->>DB: rpc refund_ai_credit()
      T-->>UI: czytelny komunikat
    else sukces
      AI-->>T: obraz wynikowy
      T->>DB: usunięcie wygasłych wizualizacji (service role)
      T-->>UI: obraz
      UI->>UI: cropFromPadded(): wycięcie oryginalnego kadru
      UI->>S: zapis pliku w folderze <user_id>/
      UI->>DB: insert client_visualizations (trigger ustawia expires_at = +7 dni)
      UI-->>K: wynik + zdarzenie lash:approved → dopasowanie salonów
    end
  end
```

Selfie nie jest zapisywane: w Storage trafia tylko wynik wizualizacji, widoczny wyłącznie dla właścicielki i tylko przez 7 dni (RLS + `expires_at`).

### 2. Dopasowanie salonów do portfolio

```mermaid
sequenceDiagram
  participant UI as SPA (Salons)
  participant M as match-salons
  participant DB as PostgreSQL
  participant S as Storage (salon-media)
  participant AI as Gemini (model multimodalny)

  UI->>M: POST wizualizacja (JWT)
  M->>DB: salony + profile właścicieli → eligibleSalons() (tylko zaakceptowane salony)
  M->>DB: zdjęcia portfolio + cache salon_photo_lash_profiles
  M->>S: portfolioPath() – tylko ścieżki właściciela, podpisane URL-e, pobranie zdjęć
  M->>AI: profil rzęs wizualizacji (+ brakujące profile zdjęć portfolio)
  M->>DB: zapis nowych profili do cache
  M->>M: profileSimilarity() dla każdego zdjęcia
  M->>M: shortlist(): do 12 zdjęć, min. 1 na salon
  M->>AI: jedno porównanie wizualne wizualizacji z kandydatami P1…P12
  AI-->>M: ocena 0–100 + widoczność rzęs dla każdego zdjęcia (JSON wg schematu, walidacja zod)
  M->>M: combinedScore() = 0,6·obraz + 0,4·cechy (+3 za zgodne oznaczenie stylu)
  M->>M: rankMatches(): próg 70, najlepsze zdjęcie salonu, max 3 salony
  M-->>UI: salony + zdjęcia-dowody + uzasadnienie
```

Decyzje projektowe:

- **Dowodem są tylko zdjęcia.** Oceny salonu ani dawne pole `portfolio` (liczbowe oceny stylów) nie biorą udziału w rankingu. Brak zdjęć daje pusty wynik, a nie wynik symulowany.
- **Dwa etapy.** Tani opis cech (z cache dla portfolio) zawęża zbiór kandydatów, a droższe porównanie wizualne odbywa się raz, na wspólnej skali dla wszystkich kandydatów. Poprzednia wersja oceniała paczki po 8 zdjęć osobno: skala nie była spójna, a dopasowanie trwało ok. 30 s; obecna 8–11 s przy gotowym cache.
- **Oznaczenie stylu przez salon jest tylko pomocnicze** (+3), bo salon może oznaczyć zdjęcie błędnie.
- **Próg 70/100 i maks. 3 salony** – wynik ma być krótką listą rekomendacji, a nie rankingiem wszystkich salonów.

### 3. Rezerwacja z zadatkiem

```mermaid
sequenceDiagram
  actor K as Klientka
  participant UI as SPA (Bookings)
  participant DB as PostgreSQL
  participant CP as create-payment
  participant G as Stripe Checkout / /mock-checkout
  participant VP as verify-payment
  participant E as send-booking-confirmation

  K->>UI: salon, usługa, pracownik, dzień
  UI->>DB: rpc booking_slots()
  DB-->>UI: wolne terminy co 15 min (godziny salonu, wizyty, zajętość zewnętrzna)
  K->>UI: termin + imię, telefon, uwagi (opis stylizacji)
  alt salon nie wymaga zadatku
    UI->>DB: rpc book_appointment_v2()
    DB->>DB: pg_advisory_xact_lock + trigger validate_appointment_booking
    DB-->>UI: id wizyty
  else zadatek > 0%
    UI->>CP: dane rezerwacji
    CP->>DB: payment_orders (pending, kwota = depositCents)
    CP-->>UI: URL bramki (Stripe albo /mock-checkout, sesja cs_mock_…)
    UI->>G: przekierowanie, płatność
    G-->>UI: powrót na /payment?session_id=…
    UI->>VP: session_id
    VP->>VP: sessionModeError() – sesja zgodna z PAYMENTS_MODE
    VP->>G: status sesji (tylko Stripe)
    VP->>DB: rpc finalize_paid_booking() – idempotentnie
    DB-->>VP: id wizyty, zadatek opłacony
    VP-->>UI: potwierdzenie
  end
  UI-->>K: BookingSummary (salon, usługa, termin, cena, zadatek)
  UI->>E: appointment_id
  E->>DB: dane wizyty, confirmation_sent_for ≠ starts_at?
  E-->>K: e-mail do klientki i do salonu (raz na termin)
```

Jeśli e-mail się nie wyśle, wizyta zostaje zapisana, a podsumowanie pokazuje ostrzeżenie.

### 4. Rejestracja salonu z NIP i akceptacja

```mermaid
sequenceDiagram
  actor S as Właściciel salonu
  participant UI as SPA (Auth)
  participant N as verify-nip
  participant MF as Wykaz VAT MF
  participant A as Supabase Auth
  participant DB as PostgreSQL
  actor AD as Administrator
  participant AU as admin-users

  S->>UI: e-mail, hasło, NIP, miasto, adres → „Sprawdź”
  UI->>UI: validNip() – suma kontrolna
  UI->>N: NIP
  alt NIP_VERIFY_MODE = offline
    N-->>UI: poprawny (tylko suma kontrolna)
  else auto / registry
    N->>MF: GET /api/search/nip/{nip}?date=…
    alt firma w wykazie
      MF-->>N: nazwa firmy
      N-->>UI: poprawny + nazwa (uzupełnia formularz)
    else wykaz nie odpowiada
      N-->>UI: auto: poprawny tylko wg sumy, registry: błąd
    end
  end
  S->>UI: „Zarejestruj salon”
  UI->>A: signUp (account_type = salon, dane firmy w metadanych)
  A->>DB: trigger handle_new_user → profiles (status pending) + ai_wallets
  A-->>S: e-mail z linkiem potwierdzającym
  Note over S,DB: Do akceptacji ApprovalGuard blokuje panel salonu
  AD->>UI: /admin – konta oczekujące na górze listy
  UI->>AU: approve(userId) (JWT, rola admin)
  AU->>DB: profiles.status = approved
  AU->>DB: salons: nowy rekord z owner_id (albo przypisanie istniejącego o tej samej nazwie)
  AU-->>UI: ok
  S->>UI: logowanie → /salon
```

Konto klientki jest aktywne od razu po potwierdzeniu e-maila (migracja 0009), konto salonu czeka na administratora.

### Stany wizyty

```mermaid
stateDiagram-v2
  [*] --> confirmed: rezerwacja / opłacony zadatek / wpis ręczny salonu
  confirmed --> confirmed: zmiana terminu (klientka lub salon)
  confirmed --> cancelled: anulowanie (klientka przed terminem lub salon)
  confirmed --> completed: salon oznacza „zrealizowana” (od chwili rozpoczęcia)
  completed --> confirmed: salon cofa oznaczenie
  completed --> [*]: termin uzupełnienia +21 dni, możliwa opinia (RPC)
  cancelled --> [*]
```

## Bezpieczeństwo

Szczegóły w [bezpieczenstwo.md](bezpieczenstwo.md). W skrócie: RLS na wszystkich tabelach, funkcje `SECURITY DEFINER` z jawnym sprawdzeniem `auth.uid()`, sekrety tylko w funkcjach serwerowych, walidacja wejścia (zod, CHECK, wyjątki w RPC), ochrona przed SSRF przy imporcie kalendarza i przed odczytem cudzych plików przy dopasowaniu.

## Znane ograniczenia

Lista opisuje rzeczy zauważone podczas przeglądu kodu, które nie zostały poprawione:

1. **Przypisanie salonu po nazwie.** Przy akceptacji konta salonu `admin-users` szuka istniejącego salonu po nazwie firmy i przypisuje mu nowego właściciela. Dwie firmy o tej samej nazwie mogłyby przejąć ten sam rekord – administrator powinien to sprawdzać przy akceptacji.
2. **NIP sprawdzany tylko przed rejestracją.** `verify-nip` wywołuje formularz; `signUp` nie weryfikuje NIP po stronie serwera, więc spreparowane żądanie mogłoby zarejestrować salon z dowolnym NIP-em. Zabezpieczeniem jest ręczna akceptacja konta przez administratora, który widzi NIP. W trybie `auto` przy niedostępnym wykazie wystarcza poprawna suma kontrolna.
3. **Wydarzenia cykliczne a zmiana czasu.** `parseIcsBusy` rozwija serie, dodając pełne doby w UTC, więc seria zdefiniowana w czasie warszawskim przesuwa się o godzinę po zmianie czasu. Obsługiwane są tylko reguły `DAILY` i `WEEKLY`.
4. **Ceny jako tekst.** `parsePriceCents` bierze pierwszą liczbę z opisu ceny, więc zapis z separatorem tysięcy („1 200 zł”) zostanie odczytany jako 1 zł. Od migracji `0006` usługi mają też pole `price_cents`.
5. **Brak webhooka Stripe.** W trybie `stripe` płatność jest potwierdzana, gdy klientka wróci na `/payment`. Jeśli zamknie kartę przed powrotem, zamówienie zostaje w stanie `pending`. Domyślnie działa symulacja (`PAYMENTS_MODE=mock`), która nie łączy się z żadnym operatorem.
6. **Powiadomienia.** E-maile o rezerwacji, odwołaniu i przeniesieniu wizyty są wysyłane (SMTP). Przypomnienie o uzupełnieniu po 21 dniach jest tylko wyświetlane w karcie klientki – nie ma wysyłki ani SMS-ów.
7. **Opinie bez formularza.** Salon może oznaczyć wizytę jako zrealizowaną, a baza obsługuje opinie (`submit_review`, jedna na wizytę), ale w aplikacji nie ma formularza, w którym klientka wystawia opinię.
8. **Ewaluacja dopasowania na danych syntetycznych.** Zdjęcia portfolio z seeda i wizualizacje testowe zostały wygenerowane modelem Gemini; wynik 9/12 (patrz [testy.md](testy.md#ewaluacja-dopasowania-salonów)) nie mówi, jak system działa na prawdziwych zdjęciach salonów. Ostatnia poprawka stabilności z PR 14 nie została sprawdzona z modelem.
9. **Zależność od płatnego API.** Wizualizacja wymaga modelu obrazu Gemini, który na darmowym planie ma limit 0. Przy wyczerpanych środkach (HTTP 402) obie funkcje AI zwracają komunikat i nie działają.
10. **Testy end-to-end i testy SQL** nie są zautomatyzowane – patrz [testy.md](testy.md).
