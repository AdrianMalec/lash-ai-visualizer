# Uruchomienie i wdrożenie

## Wymagania

- Node.js 20 lub nowszy oraz npm (alternatywnie Bun – w repozytorium jest `bun.lockb`)
- Projekt w Supabase (baza, Auth, Storage, Edge Functions)
- Opcjonalnie: [Supabase CLI](https://supabase.com/docs/guides/cli) do migracji i wdrażania funkcji
- Do pełnej funkcjonalności: konto Stripe (tryb testowy), klucz Google AI Studio (Gemini) lub klucz Lovable AI Gateway

## 1. Frontend

```bash
npm install
cp .env.example .env
npm run dev          # http://localhost:8080
```

Zmienne w `.env` (wszystkie są publiczne – trafiają do kodu w przeglądarce):

| Zmienna | Skąd |
|---|---|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API → klucz publiczny (anon / publishable) |
| `VITE_SUPABASE_PROJECT_ID` | identyfikator projektu |

Plik `.env` jest w `.gitignore` i nie powinien trafiać do repozytorium.

## 2. Baza danych

Migracje znajdują się w `drizzle/migrations` i należy je wykonać po kolei (0000 → 0008), np. w edytorze SQL Supabase albo:

```bash
psql "$DATABASE_URL" -f drizzle/migrations/0000_migration.sql
# ... kolejne pliki w kolejności numerów
```

Potrzebny jest też bucket Storage `salon-media` (zdjęcia portfolio, zdjęcia pracowników).

Pierwszego administratora nadaje się ręcznie:

```sql
insert into public.user_roles (user_id, role) values ('<uuid użytkownika>', 'admin');
update public.profiles set status = 'approved' where id = '<uuid użytkownika>';
```

## 3. Funkcje serwerowe

```bash
supabase link --project-ref <project-id>
supabase functions deploy
```

Sekrety (Supabase → Edge Functions → Secrets lub `supabase secrets set NAZWA=wartość`):

| Sekret | Używany przez |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | wszystkie funkcje (Supabase ustawia je automatycznie) |
| `GEMINI_API_KEY` | `lash-tryon` – generowanie obrazu przez Google Gemini |
| `LOVABLE_API_KEY` | `lash-tryon` (zapasowo), `match-salons` |
| `STRIPE_SECRET_KEY` | `create-payment`, `verify-payment`, `create-checkout`, `check-subscription`, `customer-portal` |

Identyfikatory produktów i cen Stripe są w `supabase/functions/_shared/payment-config.ts` – przy własnym koncie Stripe trzeba je podmienić.

## 4. Build produkcyjny

```bash
npm run build      # wynik w dist/
npm run preview    # podgląd builda
```

`dist/` to statyczne pliki, które można umieścić na dowolnym hostingu SPA (z przekierowaniem wszystkich ścieżek na `index.html`). Projekt był publikowany przez platformę Lovable.

## Uwaga o historii repozytorium

Do grudnia 2026 plik `.env` był śledzony w repozytorium. Zawierał wyłącznie adres projektu i **publiczny** klucz Supabase (ten sam, który i tak jest widoczny w kodzie strony), a nie klucze tajne. Plik został usunięty z repozytorium i dodany do `.gitignore`; pozostaje widoczny w historii commitów, której celowo nie przepisywano.
