# Wymagania

Dokument opisuje wymagania, które realizuje obecna wersja systemu. Każde wymaganie ma wskazane miejsce realizacji w kodzie, żeby można je było zweryfikować.

## Role użytkowników

| Rola | Opis |
|---|---|
| Gość | Niezalogowana osoba przeglądająca stronę główną, galerię stylizacji i publiczne profile salonów. |
| Klientka | Zarejestrowane konto typu `user`, zaakceptowane przez administratora. |
| Salon | Konto typu `salon` (firma z NIP), zaakceptowane przez administratora, właściciel rekordu w tabeli `salons`. |
| Administrator | Użytkownik z rolą `admin` w tabeli `user_roles`. |

## Wymagania funkcjonalne

### Konta i dostęp

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-01 | Rejestracja i logowanie e-mailem i hasłem, reset hasła. | `src/pages/Auth.tsx`, `src/pages/ResetPassword.tsx`, Supabase Auth |
| WF-02 | Przy rejestracji salonu system sprawdza poprawność NIP (suma kontrolna) i jego obecność w wykazie podatników VAT MF. | `supabase/functions/verify-nip` |
| WF-03 | Konto salonu ma po rejestracji status `pending` i do akceptacji przez administratora nie może korzystać z funkcji wymagających zalogowania. Konto klientki jest aktywne od razu po potwierdzeniu adresu e-mail (lub zalogowaniu przez Google). | migracje `0001`, `0009`, `ApprovalGuard.tsx` |
| WF-04 | Administrator widzi listę kont, akceptuje, odrzuca, usuwa konta i nadaje rolę administratora. | `src/pages/Admin.tsx`, `supabase/functions/admin-users` |

### Wizualizacja AI

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-10 | Użytkowniczka robi zdjęcie kamerą lub wgrywa plik ze zdjęciem oka/twarzy. | `src/components/Scanner.tsx` |
| WF-11 | Można wybrać gotowy efekt (classic, volume, cat eye, doll, fox, wet), wgrać zdjęcie inspiracji albo ustawić parametry: skręt (J–M), długość 6–18 mm, grubość, gęstość. | `Scanner.tsx`, `supabase/functions/lash-tryon` |
| WF-12 | Model AI zmienia wyłącznie rzęsy, zachowując resztę zdjęcia. | prompt w `lash-tryon/index.ts` |
| WF-13 | Każde konto ma 3 darmowe wizualizacje; kolejne z płatnego pakietu (10 szt. / 5 zł). Kredyt jest zwracany, gdy generowanie się nie uda. | `ai_wallets`, RPC `consume_ai_credit`, `refund_ai_credit` |
| WF-14 | Zatwierdzona stylizacja trafia automatycznie do uwag rezerwacji. | `styleNote()` w `src/lib/booking.ts` |

### Dopasowanie salonów

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-20 | System porównuje zatwierdzoną wizualizację ze zdjęciami portfolio salonów i pokazuje maks. 3 najlepiej pasujące salony wraz ze zdjęciami-dowodami. | `supabase/functions/match-salons` |
| WF-21 | Do rankingu biorą udział tylko salony zaakceptowanych kont typu `salon`; brak zdjęć = brak wyniku (system niczego nie symuluje). | `eligibleSalons()`, `rankMatches()` |
| WF-22 | Zdjęcie jest dopasowaniem tylko, gdy rzęsy są na nim widoczne i podobieństwo wynosi co najmniej 70/100. | `rankMatches()` |

### Rezerwacje

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-30 | Klientka wybiera salon, usługę, pracownika, dzień i wolny termin (siatka co 15 min). | `src/pages/Bookings.tsx`, RPC `booking_slots` |
| WF-31 | Terminy liczone są wg godzin otwarcia salonu w strefie Europe/Warsaw i nie kolidują z innymi wizytami ani z zajętością z zewnętrznego kalendarza. | `booking_slots`, trigger `validate_appointment_booking` |
| WF-32 | Klientka może anulować lub przełożyć potwierdzoną, przyszłą wizytę. | `canManageBooking()`, RPC `cancel_my_appointment`, `book_appointment_v2` |
| WF-33 | Wymagane są imię (2–100 znaków) i telefon (9–15 cyfr). | `validContact()` + walidacja w RPC |
| WF-34 | Jeśli salon ustawił zaliczkę (0–100%), rezerwacja wymaga płatności online; wizyta powstaje po potwierdzeniu płatności. | `create-payment`, `verify-payment`, RPC `finalize_paid_booking` |

### Panel salonu

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-40 | Salon zarządza kalendarzem wizyt (również ręcznie dodawanych), usługami, pracownikami, portfolio, profilem publicznym i godzinami rezerwacji. | `src/pages/SalonPanel.tsx` |
| WF-41 | Karta klientki: dane kontaktowe, historia, mapa rzęs (długości 4–20 mm w 3 strefach, skręt, grubość, gęstość). | `ClientCards.tsx`, `salon_clients`, `lash_mappings` |
| WF-42 | Zgoda zdrowotna i zgoda na publikację zdjęć z podpisem odręcznym. | `SignaturePad.tsx`, `health_consents` |
| WF-43 | Termin uzupełnienia rzęs liczony 21 dni po zrealizowanej wizycie i pokazywany w karcie klientki (bez wysyłki powiadomień). | `refillDate()` w `src/lib/crm.ts`, `ClientCards.tsx` |
| WF-44 | Eksport wizyt jako kanał iCal oraz import zajętości z Google / Outlook / iCloud. | `calendar-feed`, `calendar-sync` |
| WF-45 | Abonament salonu 99 zł/mies. z 14-dniowym okresem próbnym i portalem klienta Stripe. | `create-checkout`, `check-subscription`, `customer-portal` |

### Opinie

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-50 | Opinię (1–5 gwiazdek, komentarz do 1000 znaków) może wystawić tylko klientka po zrealizowanej wizycie, jedną na wizytę. | RPC `submit_review`, `canReview()` – **tylko w bazie**, brak formularza w UI (patrz [znane ograniczenia](architektura.md#znane-ograniczenia)) |

## Wymagania niefunkcjonalne

| ID | Kategoria | Wymaganie | Realizacja |
|---|---|---|---|
| WN-01 | Bezpieczeństwo | Dostęp do danych kontrolowany w bazie przez Row Level Security; operacje wrażliwe przez funkcje `SECURITY DEFINER` z jawnym sprawdzeniem `auth.uid()`. | migracje `drizzle/migrations` |
| WN-02 | Bezpieczeństwo | Klucze tajne (Stripe, AI, service role) wyłącznie w sekretach funkcji serwerowych; w przeglądarce tylko klucz publiczny Supabase. | `supabase/functions/*`, `.env.example` |
| WN-03 | Prywatność | Selfie nie jest zapisywane w bazie ani w pamięci przeglądarki; w logach nie zapisuje się obrazów, tokenów ani podpisanych URL-i. | `src/lib/salon-matching.ts`, `match-salons/index.ts` |
| WN-04 | Bezpieczeństwo | Import kalendarza tylko z HTTPS i z listy znanych dostawców (ochrona przed SSRF); podpisywane są tylko ścieżki portfolio należące do właściciela salonu. | `allowedCalendarUrl()`, `portfolioPath()` |
| WN-05 | Spójność danych | Brak podwójnych rezerwacji także przy równoległych żądaniach (`pg_advisory_xact_lock` + trigger walidujący). | migracja `0008` |
| WN-06 | Lokalizacja | Interfejs po polsku, daty i godziny w strefie Europe/Warsaw, kwoty w PLN. | `src/lib/booking.ts`, `formatPln()` |
| WN-07 | Użyteczność | Interfejs responsywny (telefon i komputer). | Tailwind, `use-mobile.tsx` |
| WN-08 | Niezawodność | Błędy AI (limit, brak środków) są komunikowane użytkowniczce, a kredyt wizualizacji jest zwracany. | `lash-tryon`, `match-salons` |
| WN-09 | Jakość | Logika domenowa wydzielona do czystych funkcji i pokryta testami jednostkowymi. | `src/lib`, `src/test` |
