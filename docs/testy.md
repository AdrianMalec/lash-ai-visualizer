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

Stan na grudzień 2026 (main po PR 14): **22 pliki, 155 testów**, wszystkie przechodzą (`npx vitest run`, ok. 4 s).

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
| `function-errors.test.ts` | `src/lib/function-errors.ts` | Czytelne komunikaty błędów wywołań funkcji serwerowych: nazwa funkcji, status HTTP, brak połączenia, treść błędu z odpowiedzi. |
| `ui.test.tsx` | `NotFound`, `cn()` | Render strony 404 z Testing Library, łączenie klas Tailwind. |

## Błędy wykryte przez testy

Podczas rozbudowy testów (grudzień 2026) wykryto i poprawiono:

1. **Wydarzenia cykliczne z `BYDAY` trafiały na zły dzień.** W `parseIcsBusy` przesunięcie od początku tygodnia do startu serii było dodawane dwa razy, więc np. seria „pon, śr, pt” rozpoczęta w poniedziałek była zapisywana jako „wt, czw, sob”. Skutkiem były błędne blokady w kalendarzu salonu (wolny termin mógł być oferowany, mimo że stylistka była zajęta). Poprawka: `supabase/functions/calendar-sync/ical.ts`.
2. **Dwa istniejące testy miały błędne oczekiwania** (format `toISOString()` z milisekundami oraz identyfikator wydarzenia niecyklicznego bez sufiksu). Kod działał poprawnie – poprawiono testy.
3. Usunięto test-szablon `example.test.ts`, który sprawdzał tylko `expect(true).toBe(true)`.

## Ewaluacja dopasowania salonów

Dopasowanie zależy od modelu AI, więc poza testami jednostkowymi reguł rankingu sprawdzono je eksperymentalnie (PR 14, grudzień 2026).

**Przebieg.** Funkcja `match-salons` uruchomiona lokalnie (Deno) z prawdziwym Gemini API, na danych z seeda: 8 salonów, każdy ze zdjęciami portfolio w 1–2 stylach, po 3–4 zdjęcia na styl. Zestaw testowy: 12 wizualizacji = 2 selfie × 6 stylów (classic, volume, cat eye, doll, fox, wet), wygenerowanych tymi samymi promptami co w `lash-tryon`. Trafienie = najlepiej dopasowany salon ma w portfolio zdjęcia w tym samym stylu co wizualizacja.

| Styl wizualizacji | Trafienia | Uwagi |
|---|---|---|
| classic | 2/2 | |
| wet | 2/2 | |
| doll | 2/2 | |
| fox | 2/2 | |
| cat eye | 1/2 | raz wskazany salon z fox eye – styl pokrewny (najdłuższe rzęsy w zewnętrznym kąciku) |
| volume | 0/2 | na obu selfie efekt volume był delikatny |
| **razem** | **9/12 (75%)** | |

Czas jednego dopasowania przy gotowym cache profili: 8–11 s (poprzednia wersja, z ocenianiem paczek po 8 zdjęć: ok. 30 s).

**Przyczyna zmiany algorytmu.** W poprzedniej wersji zdjęcia portfolio z seeda (przerobione warianty 6 zdjęć z `src/assets`) nie pokazywały swoich stylów – Gemini rozpoznawało większość jako cat eye lub volume, więc wyniki były przypadkowe. Zmieniono dane (nowe zdjęcia z wyraźnymi stylami) i algorytm (profil cech + cache, shortlista, jedno porównanie wizualne).

**Ograniczenia ewaluacji.**

- Mała próba (12 przypadków, 2 selfie) – wynik pokazuje tendencję, a nie dokładność statystyczną.
- Dane syntetyczne: zarówno portfolio, jak i wizualizacje wygenerował model Gemini; brak zdjęć prawdziwych realizacji salonów.
- Etykieta „stylu” salonu pochodzi z seeda, więc miara sprawdza zgodność stylu, a nie ocenę klientek.
- Ostatnia poprawka stabilności (etykiety P1…P12, tolerancja brakujących ocen) nie została sprawdzona z modelem – skończyły się środki na koncie Gemini.
- Model jest niedeterministyczny; powtórzenie może dać inne wyniki.

Do powtórzenia eksperymentu potrzebne są: lokalne środowisko z seedem (`npm run db:seed`), klucz Gemini z włączonymi płatnościami i zestaw wizualizacji testowych. Wyniki pojedynczych przebiegów nie są zapisane w repozytorium.

## Testy ręczne

Przepływy wymagające działającej bazy i usług zewnętrznych sprawdza się ręcznie w przeglądarce na lokalnym środowisku z seedem. Scenariusze do przejścia:

| # | Scenariusz | Oczekiwany wynik |
|---|---|---|
| R1 | Rejestracja salonu z poprawnym i błędnym NIP | błędny NIP zablokowany; poprawny – konto `pending`, e-mail w Mailpit |
| R2 | Akceptacja salonu w `/admin`, logowanie do `/salon` | panel dostępny dopiero po akceptacji |
| R3 | Wizualizacja (gotowy styl, inspiracja, parametry) | wynik w pełnym kadrze, kredyt pobrany; przy błędzie AI kredyt zwrócony |
| R4 | Porównanie 2–3 zapisanych wizualizacji, dopasowanie dla wybranej | max 3 salony ze zdjęciami-dowodami albo pusty wynik |
| R5 | Rezerwacja bez zadatku i z zadatkiem (karty testowe, BLIK, anulowanie) | wizyta tylko po udanej płatności; podsumowanie i 2 e-maile |
| R6 | Równoległa rezerwacja tego samego terminu w dwóch kartach | druga kończy się „Ten termin jest już zajęty” |
| R7 | Odwołanie i przeniesienie wizyty przez salon | e-mail do klientki; kalendarz salonu zaktualizowany |
| R8 | Oznaczenie wizyty jako zrealizowanej | karta klientki pokazuje termin uzupełnienia +21 dni |
| R9 | Import kalendarza z adresu spoza listy / bez HTTPS | odrzucenie |

> **Do uzupełnienia przez autora pracy:** które scenariusze wykonałeś, kiedy i z jakim wynikiem (najlepiej ze zrzutami ekranu).

## Czego brakuje

- Testów integracyjnych funkcji SQL (`booking_slots`, `book_appointment_v2`, trigger kolizji) na lokalnej bazie (`supabase start` + np. pgTAP).
- Testów end-to-end przepływu rezerwacji (np. Playwright).
- Testów komponentów z logiką (`Scanner`, `Bookings`, `ClientCards`) – wymagają zamockowania klienta Supabase.
- Pomiaru pokrycia kodu (`@vitest/coverage-v8` nie jest zainstalowany).
