# Przypadki użycia

## Diagram przypadków użycia

Mermaid nie ma natywnego diagramu UML przypadków użycia, dlatego zastosowano schemat blokowy: po lewej aktorzy, w środku przypadki użycia, po prawej systemy zewnętrzne.

```mermaid
flowchart LR
  gosc([Gość])
  klientka([Klientka])
  salon([Salon])
  admin([Administrator])

  subgraph System[LASHIQUE]
    UC1(UC1 Rejestracja i logowanie)
    UC2(UC2 Wizualizacja rzęs AI)
    UC3(UC3 Dopasowanie salonów)
    UC4(UC4 Rezerwacja wizyty)
    UC5(UC5 Anulowanie / zmiana terminu)
    UC6(UC6 Zakup pakietu wizualizacji)
    UC7(UC7 Wystawienie opinii *)
    UC8(UC8 Zarządzanie salonem)
    UC9(UC9 Karta klientki i zgody)
    UC10(UC10 Synchronizacja kalendarza)
    UC11(UC11 Abonament salonu)
    UC12(UC12 Akceptacja kont)
    UC13(UC13 Przegląd profili salonów)
  end

  stripe[[Stripe / symulacja]]
  smtp[[Serwer SMTP]]
  ai[[Model AI]]
  mf[[API wykazu VAT MF]]
  kal[[Kalendarz zewnętrzny]]

  gosc --> UC1
  gosc --> UC13
  klientka --> UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC13
  salon --> UC8 & UC9 & UC10 & UC11
  admin --> UC12

  UC2 --> ai
  UC3 --> ai
  UC4 -. "extend: zaliczka" .-> stripe
  UC6 --> stripe
  UC11 --> stripe
  UC1 -. "salon: weryfikacja NIP" .-> mf
  UC10 --> kal
  UC3 -. "extend: rezerwacja" .-> UC4
  UC4 --> smtp
  UC12 -. "akceptacja salonu" .-> UC8
```

\* UC7 jest zrealizowany na poziomie bazy (RPC `submit_review`), a salon może oznaczyć wizytę jako zrealizowaną, ale aplikacja nie ma jeszcze formularza opinii – patrz [znane ograniczenia](architektura.md#znane-ograniczenia).

## Opisy wybranych przypadków użycia

### UC1 – Rejestracja salonu (wariant z NIP)

| | |
|---|---|
| **Aktor** | Gość (właściciel salonu) |
| **Scenariusz główny** | 1. Gość wybiera „Zarejestruj salon”, podaje e-mail, hasło, NIP, miasto i adres. 2. Po „Sprawdź” system sprawdza sumę kontrolną NIP, a funkcja `verify-nip` wyszukuje firmę w wykazie VAT MF i uzupełnia nazwę. 3. System zakłada konto ze statusem `pending` i wysyła e-mail z linkiem potwierdzającym. 4. Po potwierdzeniu e-maila konto czeka na akceptację administratora (UC12); do tego czasu panel salonu jest zablokowany. |
| **Scenariusze alternatywne** | 2a. Błędna suma kontrolna: komunikat, rejestracja zablokowana. 2b. Wykaz MF nie odpowiada: w trybie `auto` wystarcza suma kontrolna (z komunikatem), w trybie `registry` – błąd. 4a. Administrator odrzuca konto: status `rejected`. |
| **Diagram** | [sekwencja „Rejestracja salonu z NIP i akceptacja”](architektura.md#4-rejestracja-salonu-z-nip-i-akceptacja) |

### UC2 – Wizualizacja rzęs AI

| | |
|---|---|
| **Aktor** | Klientka (zalogowana, konto zaakceptowane) |
| **Warunki wstępne** | Klientka ma co najmniej 1 kredyt wizualizacji. |
| **Scenariusz główny** | 1. Klientka otwiera sekcję wizualizacji i robi zdjęcie kamerą lub wgrywa plik. 2. Wybiera efekt gotowy, zdjęcie inspiracji albo parametry własne. 3. System pobiera 1 kredyt (`consume_ai_credit`) i wysyła zdjęcie do funkcji `lash-tryon`. 4. Model AI zwraca zdjęcie z nowymi rzęsami w pełnym kadrze i proporcjach oryginału; wynik zapisuje się na profilu klientki („Moje wizualizacje”) na 7 dni. 5. Dopasowanie salonów (UC3) startuje automatycznie; klientka może odrzucić wynik i spróbować innej stylizacji. 6. W „Moje wizualizacje” klientka porównuje 2–3 zapisane wizualizacje obok siebie, także te niewybrane wcześniej, i dla wybranej uruchamia dopasowanie salonów albo przechodzi do rezerwacji z opisem stylizacji w uwagach. |
| **Scenariusze alternatywne** | 3a. Brak kredytów: system proponuje zakup pakietu (UC6). 4a. Błąd lub limit AI: komunikat i zwrot kredytu (`refund_ai_credit`). |
| **Warunki końcowe** | Zatwierdzona wizualizacja jest przekazana do dopasowania salonów (zdarzenie `lash:approved`). Wygenerowane wizualizacje są widoczne tylko dla klientki przez 7 dni, potem wygasają i są usuwane. |

### UC3 – Dopasowanie salonów

| | |
|---|---|
| **Aktor** | Klientka |
| **Warunki wstępne** | Zatwierdzona wizualizacja (UC2). |
| **Scenariusz główny** | 1. System wysyła wizualizację do `match-salons`. 2. Funkcja pobiera salony zaakceptowanych kont i ich zdjęcia portfolio, tworzy tymczasowe podpisane URL-e. 3. Model multimodalny opisuje rzęsy wizualizacji i zdjęć portfolio stałym zestawem cech (styl, gdzie są najdłuższe rzęsy, długość, gęstość, skręt, faktura); opisy zdjęć portfolio są zapisywane w cache. 4. Najbardziej podobne cechami zdjęcia (do 12, z każdego salonu co najmniej jedno) model porównuje wizualnie z wizualizacją w jednym zapytaniu. 5. Ocena zdjęcia = 60% porównania wizualnego + 40% zgodności cech (+3, gdy styl oznaczony przez salon zgadza się z rozpoznanym). System wybiera maks. 3 salony z najlepszym zdjęciem ≥ 70. 6. Klientka widzi salony z dopasowanymi zdjęciami i może przejść do rezerwacji. |
| **Scenariusze alternatywne** | 2a. Brak zdjęć portfolio: pusty wynik z komunikatem (bez danych symulowanych). 3a. Błąd AI lub brak środków na koncie Gemini: komunikat, wizualizacja pozostaje i można ponowić. |
| **Diagram** | [sekwencja „Dopasowanie salonów do portfolio”](architektura.md#2-dopasowanie-salonów-do-portfolio) |

### UC4 – Rezerwacja wizyty

| | |
|---|---|
| **Aktor** | Klientka |
| **Scenariusz główny** | 1. Klientka wybiera salon, usługę i pracownika. 2. Wybiera dzień; system pokazuje wolne terminy (`booking_slots`). 3. Podaje imię, telefon i opcjonalnie e-mail; uwagi zawierają opis stylizacji z wizualizacji. 4. System zapisuje wizytę (`book_appointment_v2`) pod blokadą transakcyjną. 5. Wizyta pojawia się na liście klientki i w kalendarzu salonu. |
| **Scenariusze alternatywne** | 4a. Termin został w międzyczasie zajęty: błąd „Ten termin jest już zajęty”. 4b. Salon wymaga zadatku: przekierowanie do bramki płatności (Stripe Checkout albo symulowana bramka `/mock-checkout`); po powrocie `verify-payment` potwierdza płatność i `finalize_paid_booking` tworzy wizytę. 4c. Płatność odrzucona lub anulowana: zamówienie zostaje nieopłacone, wizyta nie powstaje. |
| **Warunki końcowe** | Klientka widzi podsumowanie wizyty; `send-booking-confirmation` wysyła e-mail do klientki i do salonu. Błąd wysyłki nie cofa rezerwacji. |
| **Diagram** | [sekwencja „Rezerwacja z zadatkiem”](architektura.md#3-rezerwacja-z-zadatkiem) |

### UC9 – Karta klientki i zgody

| | |
|---|---|
| **Aktor** | Salon |
| **Scenariusz główny** | 1. Salon otwiera kartę klientki (tworzoną automatycznie przy rezerwacji przez trigger `sync_salon_client`). 2. Dodaje mapę rzęs (długości wewnętrzna/środek/zewnętrzna 4–20 mm, skręt, grubość, gęstość). 3. Klientka podpisuje na ekranie formularz zdrowotny i zgodę na zdjęcia. 4. System zapisuje zgodę z podpisem, wersją formularza i datą. |

### UC10 – Synchronizacja kalendarza

| | |
|---|---|
| **Aktor** | Salon |
| **Scenariusz główny** | 1. Salon kopiuje prywatny adres kanału iCal (eksport wizyt, `calendar-feed`). 2. Wkleja adres swojego kalendarza Google/Outlook/iCloud. 3. `calendar-sync` pobiera plik ICS, rozwija wydarzenia cykliczne (DAILY/WEEKLY) na 180 dni i zapisuje je jako bloki zajętości. 4. Zajęte bloki nie są oferowane klientkom. |
| **Scenariusze alternatywne** | 2a. Adres spoza listy dostawców lub bez HTTPS: odrzucenie. |

### UC12 – Akceptacja kont

| | |
|---|---|
| **Aktor** | Administrator |
| **Scenariusz główny** | 1. Administrator otwiera panel `/admin`. 2. Widzi konta oczekujące na górze listy. 3. Akceptuje lub odrzuca konto; przy akceptacji salonu system tworzy rekord salonu na podstawie danych firmy. |
