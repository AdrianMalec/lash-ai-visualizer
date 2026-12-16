# Testy

## Uruchomienie

```bash
npm test             # jednorazowo (vitest run)
npm run test:watch   # tryb ciągły
npx vitest run src/test/calendar-extra.test.ts   # pojedynczy plik
```

Konfiguracja: `vitest.config.ts` (środowisko `jsdom`, alias `@` → `src`, setup w `src/test/setup.ts`).

## Strategia

Najważniejsze reguły biznesowe i zabezpieczenia są wydzielone do czystych funkcji (bez sieci i bazy), dzięki czemu można je testować jednostkowo. Testy funkcji serwerowych importują te same moduły, które działają w Deno (`matching.ts`, `ical.ts`, `nip.ts`, `payment-config.ts`, `payments-mode.ts`, `booking-email.ts`), więc testowany jest kod faktycznie wdrażany.

Logika w bazie (RPC, triggery, RLS) oraz integracje (Stripe, modele AI) nie są objęte testami automatycznymi – sprawdzano je ręcznie w działającej aplikacji.

## Zakres

Stan na grudzień 2026: **20 plików, 135 testów**, wszystkie przechodzą.

| Plik | Moduł | Co sprawdza |
|---|---|---|
| `booking.test.ts`, `booking-extra.test.ts` | `src/lib/booking.ts` | Walidacja imienia i telefonu (granice 2/100 znaków, 9–15 cyfr), kto i kiedy może zmienić wizytę, daty w strefie Europe/Warsaw (przejście przez północ UTC, czas letni, sylwester), opis stylizacji dla rezerwacji, limit 500 znaków. |
| `crm.test.ts`, `crm-extra.test.ts` | `src/lib/crm.ts` | Opinie tylko po zrealizowanej wizycie, termin uzupełnienia +21 dni (przez koniec roku i zmianę czasu), mapa rzęs 4–20 mm (granice, ułamki, NaN), walidacja e-maila. |
| `payments.test.ts`, `payments-extra.test.ts` | `src/lib/payments.ts`, `_shared/payment-config.ts` | Kwota zaliczki (procent, zaokrąglenie, limit 100%, wartości ujemne), odczyt ceny z tekstu, formatowanie PLN, zgodność cennika pakietu AI między frontendem a serwerem. |
| `payments-mode.test.ts` | `_shared/payments-mode.ts`, `_shared/payment-config.ts` | Wybór trybu `PAYMENTS_MODE` (domyślnie symulacja, odrzucanie literówek), rozdzielenie symulowanych i prawdziwych sesji płatności, status symulowanego abonamentu (aktywny, okres próbny, wygasły, anulowany), ceny przekazywane do Stripe Checkout i zgodność ceny abonamentu z frontendem. |
| `mock-checkout.test.ts` | `src/lib/mock-checkout.ts` | Symulowana bramka: walidacja karty (Luhn, data ważności, CVC), karty testowe odmowy i braku środków, BLIK (6 cyfr, kod odrzucony), formatowanie pól. |
| `lash-profile.test.ts` | `match-salons/matching.ts`, `gemini.ts` | Podobieństwo profili rzęs (pokrewne style, symetria), wybór kandydatów do porównania wizualnego (min. 1 zdjęcie na salon, limit), ocena końcowa 60/40 z bonusem za styl, schemat profilu i wysoka rozdzielczość obrazów. |
| `salon-matching.test.ts`, `salon-matching-extra.test.ts` | `match-salons/matching.ts` | Brak symulowanych wyników, tylko zaakceptowane salony, próg 70/100, maks. 3 salony, deterministyczny remis, bezpieczeństwo ścieżek portfolio (inny właściciel, inny bucket, zakodowane `..`). |
| `calendar.test.ts`, `calendar-extra.test.ts` | `calendar-sync/ical.ts` | Parsowanie ICS: strefy czasowe, wydarzenia całodniowe, brak DTEND, zawijanie linii, EXDATE, UNTIL, COUNT, BYDAY, INTERVAL, odrzucanie odwołanych/wolnych/błędnych wydarzeń, horyzont czasowy; lista dozwolonych adresów kalendarzy (ochrona przed SSRF). |
| `nip.test.ts` | `verify-nip/nip.ts` | Suma kontrolna NIP, format, przypadek reszty 10. |
| `gemini-match.test.ts` | `match-salons/gemini.ts` | Budowa zapytania do Gemini API (wymuszony JSON ze schematem), zamiana data URL na `inlineData`, kodowanie base64 dużych zdjęć, odczyt tekstu odpowiedzi z pominięciem części z rozumowaniem. |
| `image-frame.test.ts` | `src/lib/image-frame.ts`, `src/lib/visualizations.ts` | Dopełnianie zdjęcia do proporcji obsługiwanej przez model bez przycinania, wycinanie oryginalnego kadru z wyniku, licznik wygaśnięcia wizualizacji (7 dni). |
| `visualization-events.test.ts` | `src/lib/salon-matching.ts` | Przekazanie zatwierdzonej wizualizacji zdarzeniem i brak zapisu selfie w `localStorage` / `sessionStorage`. |
| `booking-email.test.ts` | `_shared/booking-email.ts` | Konfiguracja SMTP z env (domyślnie lokalny Mailpit, port 465 = SSL, błędne wartości), treść maila do klientki i do salonu (termin w czasie polskim, czas letni, zadatek, zmiana terminu), ucieczka HTML i brak nowych linii w temacie. |
| `booking-confirmation.test.tsx` | `Bookings`, `BookingSummary`, `src/lib/booking-confirmation.ts` | Cała rezerwacja w UI: po „Potwierdź rezerwację” zostaje podsumowanie (salon, usługa, termin, cena, zadatek) i wywoływana jest funkcja `send-booking-confirmation`; ekran nie znika po odświeżeniu listy wizyt; komunikaty o wysłanym lub niewysłanym mailu. |
| `salon-appointments.test.ts` | `src/lib/salon-appointments.ts`, `salonChangeEmail` | Statusy wizyt w panelu salonu (zrealizowana dopiero od rozpoczęcia wizyty), kiedy powiadomić klientkę o przeniesieniu, treść e-maila o odwołaniu i zmianie terminu przez salon (czas polski, brak wstrzyknięć w temat i HTML). |
| `ui.test.tsx` | `NotFound`, `cn()` | Render strony 404 z Testing Library, łączenie klas Tailwind. |

## Błędy wykryte przez testy

Podczas rozbudowy testów (grudzień 2026) wykryto i poprawiono:

1. **Wydarzenia cykliczne z `BYDAY` trafiały na zły dzień.** W `parseIcsBusy` przesunięcie od początku tygodnia do startu serii było dodawane dwa razy, więc np. seria „pon, śr, pt” rozpoczęta w poniedziałek była zapisywana jako „wt, czw, sob”. Skutkiem były błędne blokady w kalendarzu salonu (wolny termin mógł być oferowany, mimo że stylistka była zajęta). Poprawka: `supabase/functions/calendar-sync/ical.ts`.
2. **Dwa istniejące testy miały błędne oczekiwania** (format `toISOString()` z milisekundami oraz identyfikator wydarzenia niecyklicznego bez sufiksu). Kod działał poprawnie – poprawiono testy.
3. Usunięto test-szablon `example.test.ts`, który sprawdzał tylko `expect(true).toBe(true)`.

## Czego brakuje

- Testów integracyjnych funkcji SQL (`booking_slots`, `book_appointment_v2`, trigger kolizji) na lokalnej bazie (`supabase start` + np. pgTAP).
- Testów end-to-end przepływu rezerwacji (np. Playwright).
- Testów komponentów z logiką (`Scanner`, `Bookings`, `ClientCards`) – wymagają zamockowania klienta Supabase.
- Pomiaru pokrycia kodu (`@vitest/coverage-v8` nie jest zainstalowany).
