# LASHIQUE – wizualizacja stylizacji rzęs z AI i rezerwacje w salonach

Aplikacja webowa, w której klientka robi zdjęcie oka (lub wgrywa selfie), ogląda na nim wybraną stylizację rzęs wygenerowaną przez model AI, a następnie dostaje listę salonów, których **prawdziwe zdjęcia z portfolio** są najbardziej podobne do zatwierdzonej wizualizacji. Wizytę można od razu zarezerwować (opcjonalnie z zaliczką online). Salony mają własny panel: kalendarz, usługi, pracownicy, portfolio, karty klientek, zgody zdrowotne, synchronizacja z kalendarzem iCal i abonament.

Projekt realizowany jako praca inżynierska.

## Najważniejsze funkcje

| Obszar | Co robi |
|---|---|
| Wizualizacja AI | Zdjęcie z kamery lub pliku → edycja samych rzęs przez model generujący obrazy (Google Gemini, zapasowo Lovable AI Gateway). Gotowe efekty (classic, volume, cat eye, doll, fox, wet), stylizacja według zdjęcia inspiracji lub parametry własne (skręt, długość, grubość, gęstość). |
| Dopasowanie salonów | Funkcja `match-salons` porównuje wizualizację ze zdjęciami portfolio zaakceptowanych salonów (model multimodalny) i zwraca maks. 3 salony z wynikiem ≥ 70/100. |
| Rezerwacje | Wolne terminy liczone w bazie (godziny otwarcia, czas usługi, kolizje, zajętość z zewnętrznego kalendarza), strefa Europe/Warsaw, blokada transakcyjna przeciw podwójnym rezerwacjom. Anulowanie i zmiana terminu przez klientkę. |
| Płatności | Stripe Checkout: zaliczka za wizytę (% ustalany przez salon), pakiet 10 wizualizacji AI, abonament salonu z 14-dniowym okresem próbnym. |
| Panel salonu | Kalendarz, usługi, portfolio, pracownicy, profil publiczny, godziny rezerwacji, płatności, karty klientek (mapa rzęs, zgody z podpisem), opinie po wizycie, import/eksport iCal. |
| Administracja | Akceptacja/odrzucanie kont, weryfikacja NIP salonu w wykazie podatników VAT (API Ministerstwa Finansów), nadawanie roli administratora. |

## Stos technologiczny

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), React Router, TanStack Query
- **Backend (BaaS):** Supabase – PostgreSQL z Row Level Security, Auth, Storage, Edge Functions (Deno)
- **AI:** Google Gemini (generowanie obrazu), Lovable AI Gateway (zapasowo oraz porównywanie zdjęć)
- **Płatności:** Stripe
- **Testy:** Vitest + Testing Library (jsdom)
- **Migracje:** pliki SQL w `drizzle/migrations`

## Uruchomienie lokalne

Wymagania: Node.js 20+ i npm (lub Bun), konto/projekt Supabase.

```bash
git clone https://github.com/adrianmalec/lash-ai-visualizer.git
cd lash-ai-visualizer
npm install
cp .env.example .env      # uzupełnij adres i klucz publiczny Supabase
npm run dev               # http://localhost:8080
```

Pozostałe polecenia:

```bash
npm test          # testy jednostkowe (Vitest)
npm run lint      # ESLint
npm run build     # build produkcyjny do dist/
```

Konfiguracja bazy danych, funkcji serwerowych i sekretów (Stripe, klucz AI) jest opisana w [docs/uruchomienie.md](docs/uruchomienie.md).

> `package-lock.json` nie jest w pełni zsynchronizowany z `package.json` (projekt był rozwijany z `bun.lockb`), dlatego `npm ci` się nie powiedzie – używaj `npm install` albo `bun install`.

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
- [Testy](docs/testy.md)
- [Uruchomienie i wdrożenie](docs/uruchomienie.md)
- [Narzędzia AI użyte przy tworzeniu projektu](docs/narzedzia-ai.md)
