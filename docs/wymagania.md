# Wymagania

Dokument opisuje wymagania, które realizuje obecna wersja systemu (stan na grudzień 2026). Każde wymaganie ma wskazane miejsce realizacji w kodzie, żeby można je było zweryfikować.

## Role użytkowników

| Rola | Opis |
|---|---|
| Gość | Niezalogowana osoba przeglądająca stronę główną, galerię stylizacji i publiczne profile salonów. |
| Klientka | Zarejestrowane konto typu `user`, aktywne po potwierdzeniu adresu e-mail (od migracji `0009` bez akceptacji administratora). |
| Salon | Konto typu `salon` (firma z NIP), zaakceptowane przez administratora, właściciel rekordu w tabeli `salons`. |
| Administrator | Użytkownik z rolą `admin` w tabeli `user_roles`. |

## Wymagania funkcjonalne

### Konta i dostęp

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-01 | Rejestracja i logowanie e-mailem i hasłem, reset hasła. | `src/pages/Auth.tsx`, `src/pages/ResetPassword.tsx`, Supabase Auth |
| WF-02 | Przy rejestracji salonu system sprawdza poprawność NIP (suma kontrolna) i jego obecność w wykazie podatników VAT MF. | `supabase/functions/verify-nip`, `nip.ts`; zachowanie przy niedostępnym wykazie ustawia `NIP_VERIFY_MODE` (`auto`, `registry`, `offline`) |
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
| WF-15 | Wynik zachowuje pełny kadr i proporcje zdjęcia wejściowego. | `src/lib/image-frame.ts` (`padToAspect`, `cropFromPadded`) |
| WF-16 | Wygenerowane wizualizacje zapisują się na profilu klientki na 7 dni; potem wygasają i są usuwane. | `client_visualizations`, `src/lib/visualizations.ts`, migracja `0010` |
| WF-17 | Klientka porównuje 2–3 zapisane wizualizacje obok siebie i dla wybranej uruchamia dopasowanie salonów albo rezerwację. | `src/pages/Visualizations.tsx` |

### Dopasowanie salonów

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-20 | System porównuje zatwierdzoną wizualizację ze zdjęciami portfolio salonów i pokazuje maks. 3 najlepiej pasujące salony wraz ze zdjęciami-dowodami. | `supabase/functions/match-salons` |
| WF-21 | W rankingu biorą udział tylko salony zaakceptowanych kont typu `salon`; brak zdjęć = brak wyniku (system niczego nie symuluje). | `eligibleSalons()`, `rankMatches()` |
| WF-22 | Zdjęcie jest dopasowaniem tylko, gdy rzęsy są na nim widoczne i ocena łączna wynosi co najmniej 70/100. | `rankMatches()` |
| WF-23 | Ocena łączna = 60% porównania wizualnego + 40% zgodności profilu cech rzęs; oznaczenie stylu przez salon daje najwyżej +3. | `combinedScore()`, `profileSimilarity()`, `shortlist()` |
| WF-24 | Dopasowanie startuje automatycznie po wygenerowaniu wizualizacji. | zdarzenie `lash:approved`, `src/components/Salons.tsx` |

### Rezerwacje

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-30 | Klientka wybiera salon, usługę, pracownika, dzień i wolny termin (siatka co 15 min). | `src/pages/Bookings.tsx`, RPC `booking_slots` |
| WF-31 | Terminy liczone są wg godzin otwarcia salonu w strefie Europe/Warsaw i nie kolidują z innymi wizytami ani z zajętością z zewnętrznego kalendarza. | `booking_slots`, trigger `validate_appointment_booking` |
| WF-32 | Klientka może anulować lub przełożyć potwierdzoną, przyszłą wizytę. | `canManageBooking()`, RPC `cancel_my_appointment`, `book_appointment_v2` |
| WF-33 | Wymagane są imię (2–100 znaków) i telefon (9–15 cyfr). | `validContact()` + walidacja w RPC |
| WF-34 | Jeśli salon ustawił zadatek (0–100%), rezerwacja wymaga płatności online; wizyta powstaje po potwierdzeniu płatności. | `create-payment`, `verify-payment`, RPC `finalize_paid_booking` |
| WF-35 | Po rezerwacji klientka widzi podsumowanie (salon, usługa, termin, cena, zadatek), a klientka i salon dostają e-mail – raz na termin. | `BookingSummary.tsx`, `send-booking-confirmation`, `confirmation_sent_for` |
| WF-36 | Płatności działają w trybie symulacji (bramka z kartą i BLIK, bez operatora) albo przez Stripe w trybie testowym. | `PAYMENTS_MODE`, `src/pages/MockCheckout.tsx`, `_shared/payments-mode.ts` |

### Panel salonu

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-40 | Salon zarządza kalendarzem wizyt (również ręcznie dodawanych), usługami, pracownikami, portfolio, profilem publicznym i godzinami rezerwacji. | `src/pages/SalonPanel.tsx` |
| WF-41 | Karta klientki: dane kontaktowe, historia, mapa rzęs (długości 4–20 mm w 3 strefach, skręt, grubość, gęstość). | `ClientCards.tsx`, `salon_clients`, `lash_mappings` |
| WF-42 | Zgoda zdrowotna i zgoda na publikację zdjęć z podpisem odręcznym. | `SignaturePad.tsx`, `health_consents` |
| WF-43 | Termin uzupełnienia rzęs liczony 21 dni po zrealizowanej wizycie i pokazywany w karcie klientki (bez wysyłki powiadomień). | `refillDate()` w `src/lib/crm.ts`, `ClientCards.tsx` |
| WF-44 | Eksport wizyt jako kanał iCal oraz import zajętości z Google / Outlook / iCloud. | `calendar-feed`, `calendar-sync` |
| WF-45 | Abonament salonu 99 zł/mies. z 14-dniowym okresem próbnym i portalem klienta Stripe. | `create-checkout`, `check-subscription`, `customer-portal` (w trybie symulacji: aktywacja na 30 dni i anulowanie) |
| WF-46 | Salon oznacza wizytę jako zrealizowaną (od chwili jej rozpoczęcia) lub cofa oznaczenie; odwołuje i przenosi wizyty. | `SalonPanel.tsx`, `src/lib/salon-appointments.ts` |
| WF-47 | Po odwołaniu lub przeniesieniu wizyty przez salon klientka dostaje e-mail. | `notify-appointment-change` |

### Opinie

| ID | Wymaganie | Realizacja |
|---|---|---|
| WF-50 | Opinię (1–5 gwiazdek, komentarz do 1000 znaków) może wystawić tylko klientka po zrealizowanej wizycie, jedną na wizytę. | RPC `submit_review`, `canReview()` – **tylko w bazie**: salon może oznaczyć wizytę jako zrealizowaną, ale brak formularza opinii w UI (patrz [znane ograniczenia](architektura.md#znane-ograniczenia)) |

## Wymagania niefunkcjonalne

| ID | Kategoria | Wymaganie | Realizacja |
|---|---|---|---|
| WN-01 | Bezpieczeństwo | Dostęp do danych kontrolowany w bazie przez Row Level Security; operacje wrażliwe przez funkcje `SECURITY DEFINER` z jawnym sprawdzeniem `auth.uid()`. | migracje `drizzle/migrations` |
| WN-02 | Bezpieczeństwo | Klucze tajne (Stripe, AI, service role) wyłącznie w sekretach funkcji serwerowych; w przeglądarce tylko klucz publiczny Supabase. | `supabase/functions/*`, `.env.example` |
| WN-03 | Prywatność | Selfie nie jest zapisywane w bazie, Storage ani w pamięci przeglądarki; wynik wizualizacji jest przechowywany 7 dni i widoczny tylko dla właścicielki; w logach nie zapisuje się obrazów, tokenów ani podpisanych URL-i. | `src/lib/salon-matching.ts`, `match-salons/index.ts` |
| WN-04 | Bezpieczeństwo | Import kalendarza tylko z HTTPS i z listy znanych dostawców (ochrona przed SSRF); podpisywane są tylko ścieżki portfolio należące do właściciela salonu. | `allowedCalendarUrl()`, `portfolioPath()` |
| WN-05 | Spójność danych | Brak podwójnych rezerwacji także przy równoległych żądaniach (`pg_advisory_xact_lock` + trigger walidujący). | migracja `0008` |
| WN-06 | Lokalizacja | Interfejs po polsku, daty i godziny w strefie Europe/Warsaw, kwoty w PLN. | `src/lib/booking.ts`, `formatPln()` |
| WN-07 | Użyteczność | Interfejs responsywny (telefon i komputer). | Tailwind, `use-mobile.tsx` |
| WN-08 | Niezawodność | Błędy AI (limit, brak środków) są komunikowane użytkowniczce, a kredyt wizualizacji jest zwracany. | `lash-tryon`, `match-salons` |
| WN-09 | Jakość | Logika domenowa wydzielona do czystych funkcji i pokryta testami jednostkowymi. | `src/lib`, `src/test` (22 pliki, 155 testów) |
| WN-10 | Wydajność | Dopasowanie salonów trwa 8–11 s przy gotowym cache profili (pomiar na danych z seeda). | cache `salon_photo_lash_profiles`, jedno porównanie wizualne |
| WN-11 | Przenośność | Cały system uruchamia się lokalnie (Docker + Node.js), bez platformy zewnętrznej poza API Gemini. | `supabase/config.toml`, [uruchomienie.md](uruchomienie.md) |
| WN-12 | Niezawodność | Błąd wysyłki e-maila nie cofa rezerwacji ani zmiany w kalendarzu. | `src/lib/booking-confirmation.ts`, `src/lib/salon-appointments.ts` |
