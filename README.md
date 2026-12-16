# LASHIQUE – wizualizacja stylizacji rzęs z AI i rezerwacje w salonach

Aplikacja webowa, w której klientka robi zdjęcie oka (lub wgrywa selfie), ogląda na nim wybraną stylizację rzęs wygenerowaną przez model AI, a następnie dostaje listę salonów, których **prawdziwe zdjęcia z portfolio** są najbardziej podobne do zatwierdzonej wizualizacji. Wizytę można od razu zarezerwować (opcjonalnie z zadatkiem online). Salony mają własny panel: kalendarz, usługi, pracownicy, portfolio, karty klientek, zgody zdrowotne, synchronizacja z kalendarzem iCal i abonament.

Projekt realizowany jako praca inżynierska. Aplikacja powstała na platformie Lovable, a w grudniu 2026 została przeniesiona na wersję lokalną, niezależną od Lovable – szczegóły w [docs/narzedzia-ai.md](docs/narzedzia-ai.md).

## Najważniejsze funkcje

| Obszar | Co robi |
|---|---|
| Wizualizacja AI | Zdjęcie z kamery lub pliku → edycja samych rzęs przez model generujący obrazy (Google Gemini). Gotowe efekty (classic, volume, cat eye, doll, fox, wet), stylizacja według zdjęcia inspiracji lub parametry własne (skręt, długość, grubość, gęstość). |
| Dopasowanie salonów | Funkcja `match-salons` porównuje wizualizację ze zdjęciami portfolio zaakceptowanych salonów (model multimodalny) i zwraca maks. 3 salony z wynikiem ≥ 70/100. |
| Rezerwacje | Wolne terminy liczone w bazie (godziny otwarcia, czas usługi, kolizje, zajętość z zewnętrznego kalendarza), strefa Europe/Warsaw, blokada transakcyjna przeciw podwójnym rezerwacjom. Anulowanie i zmiana terminu przez klientkę. |
| Płatności | Stripe Checkout: zadatek za wizytę (% ustalany przez salon), pakiet 10 wizualizacji AI, abonament salonu z 14-dniowym okresem próbnym. Domyślnie działa symulacja bez konta Stripe (`PAYMENTS_MODE=mock`). |
| Panel salonu | Kalendarz, usługi, portfolio, pracownicy, profil publiczny, godziny rezerwacji, płatności, karty klientek (mapa rzęs, zgody z podpisem), opinie po wizycie, import/eksport iCal. |
| Administracja | Akceptacja/odrzucanie kont, weryfikacja NIP salonu w wykazie podatników VAT (API Ministerstwa Finansów), nadawanie roli administratora. |

## Stos technologiczny

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), React Router, TanStack Query
- **Backend (BaaS):** Supabase – PostgreSQL z Row Level Security, Auth, Storage, Edge Functions (Deno)
- **AI:** Google Gemini API wywoływane bezpośrednio z funkcji serwerowych (generowanie obrazu i porównywanie zdjęć), z własnym kluczem `GEMINI_API_KEY`
- **Płatności:** Stripe
- **Testy:** Vitest + Testing Library (jsdom)
- **Migracje:** pliki SQL w `drizzle/migrations`

## Uruchomienie lokalne

Projekt działa w całości na własnym komputerze: frontend (Vite), lokalny Supabase (Postgres, Auth, Storage, Edge Functions w Dockerze) i bezpośrednie wywołania Google Gemini API.

Wymagania: Node.js 20+ i npm, Docker Desktop (lub inny silnik Dockera), klucz [Google AI Studio](https://aistudio.google.com/apikey) do funkcji AI.

```bash
git clone https://github.com/adrianmalec/lash-ai-visualizer.git
cd lash-ai-visualizer
npm install

npm run db:start          # lokalny Supabase (pierwsze uruchomienie pobiera obrazy Dockera)
npm run db:migrate        # migracje z drizzle/migrations do lokalnej bazy

cp .env.example .env      # adres i klucz publiczny lokalnego Supabase są już wpisane
cp supabase/functions/.env.example supabase/functions/.env   # wpisz GEMINI_API_KEY
npm run functions:serve   # funkcje serwerowe (w osobnym terminalu)

npm run dev               # http://localhost:8080
```

Pozostałe polecenia:

```bash
npm test          # testy jednostkowe (Vitest)
npm run lint      # ESLint
npm run build     # build produkcyjny do dist/
npm run db:stop   # zatrzymanie lokalnego Supabase
```

Szczegóły (pierwszy administrator, rejestracja salonów, e-maile w Mailpit, logowanie przez Google z instrukcją klienta OAuth, Stripe, wdrożenie do chmury) są w [docs/uruchomienie.md](docs/uruchomienie.md).

## Struktura repozytorium

```
src/
  pages/            widoki (strona główna, logowanie, rezerwacje, panel salonu, admin, płatność)
  components/       komponenty aplikacji (Scanner – wizualizacja AI, Salons – dopasowanie, ClientCards, ...)
  components/ui/    komponenty shadcn/ui
  lib/              logika domenowa bez UI (rezerwacje, CRM, płatności, dopasowanie)
  integrations/     klient Supabase i wygenerowane typy bazy
  test/             testy Vitest
supabase/functions/ funkcje serwerowe (Deno): lash-tryon, match-salons, płatności, kalendarz, admin, NIP
drizzle/migrations/ migracje SQL schematu bazy
docs/               dokumentacja projektowa
```

## Dokumentacja

- [Wymagania funkcjonalne i niefunkcjonalne](docs/wymagania.md)
- [Przypadki użycia](docs/przypadki-uzycia.md)
- [Architektura systemu](docs/architektura.md)
- [Model danych (ERD)](docs/baza-danych.md)
- [Bezpieczeństwo](docs/bezpieczenstwo.md)
- [Testy](docs/testy.md)
- [Uruchomienie i wdrożenie](docs/uruchomienie.md)
- [Narzędzia AI użyte przy tworzeniu projektu](docs/narzedzia-ai.md)
- [Plan pracy inżynierskiej (materiał do rozdziałów)](docs/plan-pracy.md)
