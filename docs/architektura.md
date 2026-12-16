# Architektura systemu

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
    ST[(Storage<br/>bucket salon-media)]
    subgraph EF[Edge Functions - Deno]
      TRY[lash-tryon]
      MATCH[match-salons]
      PAY[create-payment<br/>verify-payment]
      SUB[create-checkout<br/>check-subscription<br/>customer-portal]
      CAL[calendar-sync<br/>calendar-feed]
      ADM[admin-users]
      NIP[verify-nip]
    end
  end

  GEM[[Google Gemini API]]
  STRIPE[[Stripe]]
  MF[[Wykaz podatników VAT MF]]
  ICS[[Google / Outlook / iCloud<br/>kalendarze ICS]]

  SPA -- "supabase-js (klucz publiczny + JWT)" --> AUTH
  SPA -- "zapytania i RPC" --> DB
  SPA -- "upload zdjęć" --> ST
  SPA -- "functions.invoke" --> EF

  TRY --> GEM
  MATCH --> GEM
  MATCH --> ST
  PAY --> STRIPE
  SUB --> STRIPE
  NIP --> MF
  CAL --> ICS
  EF -- "service role" --> DB
```

## Warstwy w kodzie

| Warstwa | Katalog | Odpowiedzialność |
|---|---|---|
| Widoki | `src/pages` | Routing (`App.tsx`): `/`, `/auth`, `/bookings`, `/salon`, `/salon/:id`, `/admin`, `/payment`, `/reset-password`. |
| Komponenty | `src/components` | Elementy interfejsu, w tym `Scanner` (wizualizacja), `Salons` (dopasowanie), `ClientCards`, `CalendarSync`, `SalonPayments`. |
| Logika domenowa | `src/lib`, `supabase/functions/*/matching.ts`, `ical.ts`, `nip.ts` | Czyste funkcje bez zależności od UI i sieci – testowane jednostkowo. Część jest współdzielona przez frontend i funkcje serwerowe. |
| Integracja | `src/integrations/supabase` | Klient Supabase i wygenerowane typy tabel. |
| Funkcje serwerowe | `supabase/functions` | Operacje z sekretami: AI, Stripe, administracja kontami, pobieranie kalendarzy, weryfikacja NIP. |
| Baza danych | `drizzle/migrations` | Schemat, polityki RLS, funkcje RPC (`booking_slots`, `book_appointment_v2`, `consume_ai_credit`, `submit_review`, ...), triggery. |

## Kluczowe przepływy

### Wizualizacja AI i dopasowanie salonów

```mermaid
sequenceDiagram
  actor K as Klientka
  participant UI as SPA (Scanner / Salons)
  participant DB as PostgreSQL
  participant T as lash-tryon
  participant AI as Google Gemini API
  participant M as match-salons
  participant S as Storage

  K->>UI: zdjęcie + wybór stylizacji
  UI->>T: POST obraz, styl, parametry (JWT)
  T->>DB: rpc consume_ai_credit()
  alt brak kredytów
    DB-->>T: NO_AI_CREDITS
    T-->>UI: 402 (propozycja zakupu pakietu)
  else kredyt pobrany
    T->>AI: prompt "edytuj tylko rzęsy" + obraz
    alt błąd AI
      T->>DB: rpc refund_ai_credit()
      T-->>UI: komunikat błędu
    else sukces
      AI-->>T: obraz wynikowy
      T-->>UI: obraz (nie zapisywany w bazie)
    end
  end
  UI->>M: POST wizualizacja (JWT) – automatycznie po wygenerowaniu
  M->>DB: salony zaakceptowanych kont + zdjęcia portfolio + cache profili rzęs
  M->>S: podpisane URL-e (tylko ścieżki właściciela), pobranie zdjęć
  M->>AI: profil rzęs wizualizacji (i brakujących zdjęć portfolio → cache)
  M->>M: profileSimilarity() + shortlist(): do 12 kandydatów, min. 1 na salon
  M->>AI: jedno porównanie wizualne wizualizacji z kandydatami
  AI-->>M: ocena 0-100 + widoczność rzęs
  M->>M: combinedScore() 60% obraz + 40% cechy (+3 za zgodne oznaczenie stylu); rankMatches(): próg 70, max 3 salony
  M-->>UI: salony + zdjęcia-dowody
```

### Rezerwacja z zaliczką

```mermaid
sequenceDiagram
  actor K as Klientka
  participant UI as SPA (Bookings)
  participant DB as PostgreSQL
  participant CP as create-payment
  participant ST as Stripe
  participant VP as verify-payment

  K->>UI: salon, usługa, pracownik, dzień
  UI->>DB: rpc booking_slots()
  DB-->>UI: wolne terminy (co 15 min)
  K->>UI: termin + dane kontaktowe
  alt salon nie wymaga zaliczki
    UI->>DB: rpc book_appointment_v2()
    DB->>DB: advisory lock + trigger walidujący kolizje
    DB-->>UI: id wizyty
  else zaliczka > 0%
    UI->>CP: dane rezerwacji
    CP->>DB: payment_orders (pending)
    CP->>ST: Checkout Session
    CP-->>UI: URL płatności
    UI->>ST: przekierowanie, płatność
    ST-->>UI: powrót na /payment?session_id=...
    UI->>VP: session_id
    VP->>ST: sprawdzenie statusu sesji
    VP->>DB: rpc finalize_paid_booking()
    DB-->>VP: wizyta utworzona, zaliczka opłacona
    VP-->>UI: potwierdzenie
  end
```

### Stany wizyty

```mermaid
stateDiagram-v2
  [*] --> confirmed: rezerwacja / opłacona zaliczka
  confirmed --> cancelled: anulowanie (przed terminem)
  confirmed --> confirmed: zmiana terminu
  confirmed --> completed: zrealizowana (tylko w bazie, brak przycisku w UI)
  completed --> [*]: możliwa opinia, przypomnienie po 21 dniach
  cancelled --> [*]
```

## Bezpieczeństwo

- **RLS na wszystkich tabelach.** Salon widzi i zmienia tylko swoje dane (`owns_salon()`), klientka tylko swoje wizyty (RPC filtrujące po `auth.uid()`), administrator wszystko (`has_role()`).
- **Funkcje `SECURITY DEFINER`** z ustawionym `search_path` dla operacji przekraczających uprawnienia pojedynczej roli (np. wolne terminy bez ujawniania danych innych klientek).
- **Sekrety tylko po stronie serwera**: `STRIPE_SECRET_KEY`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Walidacja wejścia** w funkcjach serwerowych (zod) i w bazie (CHECK, wyjątki w RPC).
- **SSRF**: import kalendarza tylko przez HTTPS z domen Google, Microsoft i iCloud.

## Znane ograniczenia

Lista uczciwie opisuje rzeczy, które zauważono podczas przeglądu kodu i nie zostały jeszcze poprawione:

1. **Przypisanie salonu po nazwie.** Przy akceptacji konta salonu `admin-users` szuka istniejącego salonu po nazwie firmy i przypisuje mu nowego właściciela. Dwie firmy o tej samej nazwie mogłyby przejąć ten sam rekord – administrator powinien to weryfikować przy akceptacji.
2. **Wydarzenia cykliczne a zmiana czasu.** `parseIcsBusy` rozwija serie, dodając pełne doby w UTC, więc seria zdefiniowana w czasie warszawskim przesuwa się o godzinę po zmianie czasu. Obsługiwane są tylko reguły `DAILY` i `WEEKLY`.
3. **Ceny jako tekst.** `parsePriceCents` bierze pierwszą liczbę z opisu ceny, więc zapis z separatorem tysięcy („1 200 zł”) zostanie odczytany jako 1 zł. Od migracji `0006` usługi mają też pole `price_cents`.
4. **Brak webhooka Stripe.** Płatność jest potwierdzana, gdy klientka wróci na stronę `/payment`. Jeśli zamknie kartę przed powrotem, zamówienie zostaje w stanie `pending`.
5. **Powiadomienia e-mail/SMS** nie są wysyłane (brak skonfigurowanej domeny nadawcy i dostawcy SMS – patrz `roadmap.md`).
6. **Status „zrealizowana” i opinie bez interfejsu.** Baza obsługuje status `completed`, datę realizacji, RPC `submit_review` i przypomnienie po 21 dniach, ale w panelu salonu nie ma akcji oznaczającej wizytę jako zrealizowaną, a w aplikacji nie ma formularza opinii. Funkcje te działają więc tylko na poziomie bazy.
7. **Testy end-to-end** (przeglądarka + prawdziwa baza) nie są zautomatyzowane – patrz [testy.md](testy.md).
