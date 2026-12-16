# Plan pracy inżynierskiej – materiał do rozdziałów

To jest **plan i zbiór materiału**, a nie tekst pracy. Każdy rozdział ma: cel, punkty do opisania, fakty z projektu, decyzje projektowe do uzasadnienia, odwołania do diagramów w `docs/` i źródła do sprawdzenia. Treść rozdziałów pisze autor pracy. Układ odpowiada typowej pracy inżynierskiej z informatyki; przed pisaniem porównaj go z wytycznymi swojego wydziału i promotora (wymagana objętość, kolejność rozdziałów, styl bibliografii, oświadczenia).

Pozycje literatury podane niżej to propozycje do weryfikacji: przed zacytowaniem sprawdź wydanie, rok i strony w bibliotece lub katalogu.

---

## Strona tytułowa, oświadczenia, streszczenie

- Tytuł roboczy do uzgodnienia z promotorem, np. w duchu: „System webowy do wizualizacji stylizacji rzęs z wykorzystaniem generatywnej AI i dopasowania salonów na podstawie portfolio”.
- Streszczenie PL i abstract EN (zwykle do 1 strony): problem, rozwiązanie, technologie, wynik ewaluacji (9/12), ograniczenia.
- Słowa kluczowe: generatywna sztuczna inteligencja, edycja obrazu, system rezerwacji, PostgreSQL, Row Level Security, React, Supabase.
- **Oświadczenie o wykorzystaniu narzędzi AI** – sprawdź, czy uczelnia ma wzór. Materiał: [narzedzia-ai.md](narzedzia-ai.md) (Lovable – generowanie kodu aplikacji; Claude – dokumentacja, testy, porządki, przeniesienie na wersję lokalną, funkcje z grudnia 2026). Sekcja „Wkład autora” w tym pliku jest do uzupełnienia przez Ciebie.

## Wstęp

**Cel:** wprowadzić problem, cel i zakres pracy.

Punkty:
- Problem: klientka nie wie przed wizytą, jak będzie wyglądać w danej stylizacji rzęs; trudno ocenić, który salon robi podobne stylizacje.
- Cel pracy: zaprojektowanie i implementacja systemu, który (1) pokazuje stylizację na zdjęciu klientki, (2) wskazuje salony na podstawie ich rzeczywistych zdjęć portfolio, (3) pozwala zarezerwować wizytę, (4) daje salonom narzędzia do obsługi wizyt i klientek.
- Zakres: aplikacja webowa (SPA), backend BaaS, integracje (Gemini, Stripe/symulacja, wykaz VAT MF, SMTP, kalendarze ICS). Poza zakresem: aplikacja mobilna natywna, wdrożenie produkcyjne, powiadomienia SMS.
- Struktura pracy – krótki opis kolejnych rozdziałów.

## Rozdział 1. Analiza dziedziny i istniejących rozwiązań

**Cel:** pokazać kontekst i lukę, którą wypełnia system.

Punkty:
- Branża stylizacji rzęs: rodzaje efektów (classic, volume, cat eye, doll, fox, wet), parametry (skręt J–M, długość 6–18 mm, grubość, gęstość), mapa rzęs, uzupełnianie co ok. 3 tygodnie. Fakty z projektu: stałe w `Scanner.tsx`, mapa rzęs 4–20 mm w 3 strefach (`lash_mappings`), uzupełnienie +21 dni (`refillDate()`).
- Istniejące rozwiązania do porównania (sprawdź aktualny stan samodzielnie): platformy rezerwacji usług beauty (np. Booksy, Fresha), aplikacje wirtualnej przymierzalni makijażu (wirtualny try-on), ogólne narzędzia AI do edycji zdjęć. Kryteria porównania: wizualizacja rzęs, dopasowanie salonu do stylizacji, rezerwacja, CRM salonu, zadatki.
- Wniosek do sprawdzenia w porównaniu: brak połączenia wizualizacji stylizacji z doborem salonu na podstawie portfolio.
- Generatywna AI do edycji obrazu: modele dyfuzyjne / multimodalne, edycja lokalna („zmień tylko rzęsy”), modele multimodalne do porównywania obrazów.

Źródła do sprawdzenia:
- Dokumentacja Google Gemini API – generowanie i edycja obrazów, rozumienie obrazów, structured output (ai.google.dev).
- Prace przeglądowe o modelach dyfuzyjnych i edycji obrazu sterowanej tekstem – wyszukaj w Google Scholar / IEEE Xplore: „text-guided image editing diffusion”, „virtual try-on makeup”.
- Strony porównywanych serwisów (data dostępu w przypisie).

## Rozdział 2. Wymagania i analiza systemu

**Cel:** formalnie opisać, co system ma robić.

Punkty:
- Aktorzy i role: Gość, Klientka, Salon, Administrator – [wymagania.md](wymagania.md#role-użytkowników).
- 33 wymagania funkcjonalne WF-01…WF-50 w grupach (konta, wizualizacja, dopasowanie, rezerwacje, panel salonu, opinie) – [wymagania.md](wymagania.md).
- Wymagania niefunkcjonalne WN-01…WN-12 (bezpieczeństwo, prywatność, spójność, lokalizacja, wydajność, przenośność) – [wymagania.md](wymagania.md#wymagania-niefunkcjonalne).
- Diagram przypadków użycia – [przypadki-uzycia.md](przypadki-uzycia.md). Opisy UC1 (rejestracja salonu z NIP), UC2, UC3, UC4, UC9, UC10, UC12.
- Reguły biznesowe warte osobnego wymienienia: 3 darmowe wizualizacje, pakiet 10 szt. / 5 zł, zadatek 0–100%, abonament 99 zł/mies. z 14-dniowym okresem próbnym, siatka terminów co 15 min, strefa Europe/Warsaw, wizualizacje przechowywane 7 dni, próg dopasowania 70/100 i max 3 salony.

Źródła do sprawdzenia:
- I. Sommerville, *Inżynieria oprogramowania* (PWN) – wymagania funkcjonalne i niefunkcjonalne.
- M. Fowler, *UML w kropelce* – przypadki użycia, diagramy sekwencji.
- ISO/IEC 25010 – model jakości (do klasyfikacji wymagań niefunkcjonalnych).

## Rozdział 3. Wybór technologii

**Cel:** uzasadnić stos technologiczny.

Punkty i decyzje:
- SPA w React + TypeScript + Vite: typowanie, ekosystem komponentów (shadcn/ui na Radix – dostępność), szybki build.
- Supabase zamiast własnego backendu: PostgreSQL + Auth + Storage + Edge Functions w jednym; reguły dostępu w bazie (RLS) zamiast w warstwie API; możliwość pełnego uruchomienia lokalnie w Dockerze. Alternatywy do porównania: własne API (Node/Express, Django), Firebase.
- Logika krytyczna w bazie (RPC, triggery): rezerwacje i płatności muszą być spójne niezależnie od klienta.
- Gemini API: jeden dostawca do edycji obrazu i porównania zdjęć; wymuszony JSON ze schematem. Ryzyko: koszt i limity (model obrazu nie działa na darmowym planie).
- Stripe Checkout + tryb symulacji: dane kart nie trafiają do systemu; symulacja pozwala pokazać przepływ bez konta.
- Vitest + Testing Library: ten sam ekosystem co Vite; testy importują moduły funkcji Deno.
- Historia technologiczna projektu (do opisania zgodnie z prawdą): start w Lovable, przeniesienie na wersję lokalną w grudniu 2026 – [narzedzia-ai.md](narzedzia-ai.md).

Materiał: [architektura.md – stos technologiczny](architektura.md#stos-technologiczny-i-uzasadnienie).

Źródła do sprawdzenia: dokumentacja React (react.dev), Vite (vitejs.dev), Supabase (supabase.com/docs – Auth, RLS, Edge Functions), PostgreSQL (postgresql.org/docs – RLS, advisory locks, SECURITY DEFINER), Deno (deno.com), Stripe Checkout (docs.stripe.com).

## Rozdział 4. Projekt systemu

**Cel:** pokazać architekturę i model danych.

Punkty:
- Architektura ogólna i podział na warstwy – [architektura.md](architektura.md#widok-ogólny), tabela warstw i lista 13 funkcji serwerowych.
- Model danych: ERD (20 tabel w schemacie `public` oraz `auth.users`), opis kluczowych encji, historia migracji 0000–0012 – [baza-danych.md](baza-danych.md).
- Diagramy sekwencji czterech kluczowych przepływów – [architektura.md](architektura.md#kluczowe-przepływy):
  1. wizualizacja AI,
  2. dopasowanie salonów do portfolio,
  3. rezerwacja z zadatkiem,
  4. rejestracja salonu z NIP i akceptacja.
- Diagram stanów wizyty (`confirmed` / `completed` / `cancelled`).
- Projekt bezpieczeństwa: role, macierz uprawnień, warstwy ochrony – [bezpieczenstwo.md](bezpieczenstwo.md).
- Projekt interfejsu: lista widoków (`/`, `/visualizations`, `/bookings`, `/salon`, `/salon/:id`, `/admin`, `/payment`, `/mock-checkout`), responsywność. Materiał: zrzuty ekranu do wykonania (jeden jest w plikach projektu: symulowana bramka).

Decyzje do uzasadnienia:
- Dlaczego selfie nie jest przechowywane, a wynik tylko 7 dni (prywatność, RODO – minimalizacja danych).
- Dlaczego rezerwacje online i wpisy ręczne salonu są w jednej tabeli `appointments` (jedno źródło prawdy dla kolizji).
- Dlaczego cena jest zapisywana w wizycie (`price_snapshot`) – zmiana cennika nie zmienia historii.

## Rozdział 5. Implementacja

**Cel:** opisać najciekawsze rozwiązania, z krótkimi fragmentami kodu.

### 5.1 Wizualizacja AI
- Prompt „edytuj tylko rzęsy”, trzy tryby (gotowy styl, zdjęcie inspiracji, parametry) – `supabase/functions/lash-tryon/index.ts`.
- Zachowanie pełnego kadru: dopełnienie do najbliższych proporcji obsługiwanych przez model, `imageConfig.aspectRatio`, wycięcie oryginalnego obszaru – `src/lib/image-frame.ts`.
- Kredyty: `consume_ai_credit` przed wywołaniem, `refund_ai_credit` przy błędzie.
- Wizualizacje zapisane 7 dni: trigger `set_visualization_expiry`, RLS, sprzątanie w `lash-tryon`.

### 5.2 Dopasowanie salonów
- Algorytm dwuetapowy: profil cech (styl, miejsce najdłuższych rzęs, długość, gęstość, skręt, faktura) → `profileSimilarity()` z wagami 0,32 / 0,2 / 0,2 / 0,1 / 0,06 / 0,12 i tablicą stylów pokrewnych → `shortlist()` (12, min. 1 na salon) → jedno porównanie wizualne → `combinedScore()` (60/40, +3) → `rankMatches()` (próg 70, max 3) – `supabase/functions/match-salons/matching.ts`.
- Cache profili (`salon_photo_lash_profiles`, ważny dla pary URL + model).
- Wymuszony JSON ze schematem + walidacja zod, jedna ponowna próba, tolerancja brakujących ocen – `gemini.ts`, `index.ts`.
- Historia: pierwsza wersja (ocena paczkami po 8 zdjęć, ~30 s, niespójna skala, przypadkowe wyniki na nieczytelnym portfolio) → obecna (8–11 s). To dobry materiał na opis iteracyjnego ulepszania.

### 5.3 Rezerwacje
- `booking_slots`: godziny salonu w Europe/Warsaw, czas usługi, kolizje, zajętość z kalendarza zewnętrznego, siatka 15 min.
- Ochrona przed podwójną rezerwacją: `pg_advisory_xact_lock` + trigger `validate_appointment_booking`.
- Anulowanie i zmiana terminu przez klientkę i salon; e-maile (`send-booking-confirmation`, `notify-appointment-change`, `confirmation_sent_for`).

### 5.4 Płatności
- Zadatek, pakiet AI, abonament; tryby `mock` / `stripe` (`_shared/payments-mode.ts`); idempotentne `finalize_paid_booking`, `claim_paid_ai_pack`; symulowana bramka (Luhn, karty testowe, BLIK) – `src/lib/mock-checkout.ts`.

### 5.5 Panel salonu
- Kalendarz, statusy wizyt, karty klientek (tworzone triggerem `sync_salon_client`), mapa rzęs, zgody z podpisem odręcznym (`SignaturePad.tsx`), import/eksport iCal (parser ICS z regułami RRULE – `ical.ts`).

### 5.6 Rejestracja salonu i administracja
- Suma kontrolna NIP (`nip.ts`), wykaz VAT MF, `NIP_VERIFY_MODE`; akceptacja w `admin-users`.

Źródła do sprawdzenia: RFC 5545 (iCalendar), dokumentacja API Wykazu podatników VAT (Ministerstwo Finansów, wl-api.mf.gov.pl), algorytm sumy kontrolnej NIP (opis w źródłach urzędowych), algorytm Luhna (ISO/IEC 7812), dokumentacja PostgreSQL – advisory locks.

## Rozdział 6. Testy i ewaluacja

**Cel:** pokazać, jak sprawdzono poprawność i jakość.

Punkty:
- Strategia: logika domenowa jako czyste funkcje, testy importują kod wdrażany w Deno – [testy.md](testy.md#strategia).
- Zakres: 22 pliki, 155 testów (tabela modułów) – [testy.md](testy.md#zakres).
- Błędy wykryte przez testy: zły dzień tygodnia dla serii `BYDAY` w parserze ICS (opis przyczyny i skutku) – [testy.md](testy.md#błędy-wykryte-przez-testy).
- Ewaluacja dopasowania: 9/12 (75%), tabela per styl, czas 8–11 s, interpretacja błędów (cat eye → fox jako styl pokrewny; volume niewidoczny na selfie) – [testy.md](testy.md#ewaluacja-dopasowania-salonów).
- Ograniczenia ewaluacji – **koniecznie opisać**: mała próba, dane syntetyczne (portfolio i wizualizacje wygenerowane przez Gemini), niedeterminizm modelu, ostatnia poprawka niezweryfikowana z modelem.
- Testy ręczne R1–R9 – tabela scenariuszy w [testy.md](testy.md#testy-ręczne); wyniki i zrzuty uzupełniasz sam.
- Czego brakuje: testy SQL (np. pgTAP), E2E (np. Playwright), pomiar pokrycia.

Propozycja rozszerzenia (jeśli starczy czasu i środków na API): powtórzyć ewaluację na większym zestawie, policzyć trafność top-1 i top-3, kilka przebiegów dla oceny niedeterminizmu.

Źródła do sprawdzenia: dokumentacja Vitest, Testing Library; literatura o testowaniu oprogramowania (np. piramida testów); miary trafności rekomendacji (precision@k).

## Rozdział 7. Uruchomienie i wdrożenie

**Cel:** pokazać, że system da się uruchomić i jak go wdrożyć.

Punkty (materiał w [uruchomienie.md](uruchomienie.md)):
- Środowisko lokalne: Node.js 20, Docker, Supabase CLI; porty i usługi (tabela na początku pliku).
- Migracje (drizzle-kit), seed (8 salonów, klientka testowa), pierwszy administrator.
- Konfiguracja: sekrety funkcji, `PAYMENTS_MODE`, `NIP_VERIFY_MODE`, SMTP / Mailpit, logowanie Google.
- Wdrożenie do chmury: build statyczny `dist/`, `supabase link`, migracje, `functions deploy`, `secrets set`.
- Koszty i ograniczenia eksploatacji: płatny model obrazu Gemini, brak webhooka Stripe.

## Podsumowanie i wnioski

Punkty:
- Które cele i wymagania zrealizowano (odwołanie do tabel WF/WN), a które częściowo: opinie bez formularza, przypomnienia bez wysyłki, brak SMS.
- Znane ograniczenia – [architektura.md](architektura.md#znane-ograniczenia) (10 punktów; wybierz najważniejsze).
- Kierunki rozwoju: formularz opinii, webhook Stripe, weryfikacja NIP po stronie serwera, przypisanie salonu po identyfikatorze zamiast nazwy, ewaluacja na prawdziwych zdjęciach salonów, testy SQL i E2E, powiadomienia o uzupełnieniu, aplikacja PWA.
- Wnioski z użycia narzędzi AI w procesie wytwórczym – Twoje własne obserwacje (co działało, co trzeba było weryfikować i poprawiać).

## Bibliografia

Zbierz w jednym stylu (zapytaj promotora: numeryczny lub autor-rok). Kategorie:
- książki z inżynierii oprogramowania i UML (Sommerville, Fowler),
- dokumentacja techniczna (React, Vite, Supabase, PostgreSQL, Deno, Gemini API, Stripe, Vitest) z datą dostępu,
- normy i specyfikacje (RFC 5545, ISO/IEC 25010, ISO/IEC 7812),
- akty prawne (RODO – rozporządzenie (UE) 2016/679; przepisy o NIP),
- artykuły naukowe o generatywnej edycji obrazu i wirtualnym try-on (do wyszukania),
- strony porównywanych serwisów.

## Załączniki

- Załącznik A: dokumentacja techniczna – katalog `docs/` (lub jej wersja PDF).
- Załącznik B: instrukcja uruchomienia – [uruchomienie.md](uruchomienie.md).
- Załącznik C: kod źródłowy (repozytorium / nośnik).
- Załącznik D: zrzuty ekranu interfejsu.
- Spis rysunków i tabel – diagramy z `docs/` można wyeksportować z Mermaid do PNG/SVG (np. mermaid.live lub `@mermaid-js/mermaid-cli`).

## Lista diagramów do wykorzystania

| Diagram | Plik |
|---|---|
| Architektura ogólna | [architektura.md](architektura.md#widok-ogólny) |
| Przypadki użycia | [przypadki-uzycia.md](przypadki-uzycia.md#diagram-przypadków-użycia) |
| ERD | [baza-danych.md](baza-danych.md#diagram-erd) |
| Sekwencja: wizualizacja AI | [architektura.md](architektura.md#1-wizualizacja-ai) |
| Sekwencja: dopasowanie salonów | [architektura.md](architektura.md#2-dopasowanie-salonów-do-portfolio) |
| Sekwencja: rezerwacja z zadatkiem | [architektura.md](architektura.md#3-rezerwacja-z-zadatkiem) |
| Sekwencja: rejestracja salonu z NIP | [architektura.md](architektura.md#4-rejestracja-salonu-z-nip-i-akceptacja) |
| Stany wizyty | [architektura.md](architektura.md#stany-wizyty) |
| Warstwy zabezpieczeń | [bezpieczenstwo.md](bezpieczenstwo.md#warstwy-zabezpieczeń) |
