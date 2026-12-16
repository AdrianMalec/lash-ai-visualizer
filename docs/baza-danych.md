# Model danych

Schemat powstaje z migracji SQL w `drizzle/migrations` (0000–0012) i działa w PostgreSQL (Supabase). Tabela `auth.users` należy do Supabase Auth. Typy TypeScript odpowiadające tabelom są w `src/integrations/supabase/types.ts`.

## Diagram ERD

Diagram zawiera najważniejsze kolumny; pełne definicje są w migracjach.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1"
  AUTH_USERS ||--o{ USER_ROLES : ma
  PROFILES ||--|| AI_WALLETS : portfel
  AUTH_USERS ||--o{ CLIENT_VISUALIZATIONS : "wizualizacje (7 dni)"
  PROFILES ||--o{ SALONS : "jest właścicielem (owner_id)"
  PROFILES ||--o{ PAYMENT_ORDERS : "zamawia (user_id)"
  SALONS ||--o{ SALON_PHOTOS : portfolio
  SALON_PHOTOS ||--o| SALON_PHOTO_LASH_PROFILES : "profil rzęs (cache)"
  SALONS ||--o{ SALON_EMPLOYEES : zatrudnia
  SALONS ||--o{ SALON_SERVICES : oferuje
  SALONS ||--o{ SALON_BOOKING_HOURS : "godziny (0-6)"
  SALONS ||--o{ APPOINTMENTS : wizyty
  SALONS ||--o| SALON_SUBSCRIPTIONS : abonament
  SALONS ||--o| CALENDAR_CONNECTIONS : kalendarz
  SALONS ||--o{ EXTERNAL_BUSY_BLOCKS : zajetosc
  SALONS ||--o{ SALON_CLIENTS : klientki
  SALONS ||--o{ SALON_REVIEWS : opinie
  SALON_EMPLOYEES |o--o{ APPOINTMENTS : prowadzi
  SALON_SERVICES |o--o{ APPOINTMENTS : dotyczy
  APPOINTMENTS |o--o{ PAYMENT_ORDERS : zadatek
  APPOINTMENTS ||--o| SALON_REVIEWS : ocena
  SALON_CLIENTS ||--o{ LASH_MAPPINGS : "mapy rzęs"
  SALON_CLIENTS ||--o{ HEALTH_CONSENTS : zgody
  APPOINTMENTS |o--o{ LASH_MAPPINGS : "przy wizycie"
  APPOINTMENTS |o--o{ HEALTH_CONSENTS : "przy wizycie"

  PROFILES {
    uuid id PK "= auth.users.id"
    text email
    text account_type "user | salon"
    text status "pending | approved | rejected"
    text company_name
    text nip
    text city
  }
  USER_ROLES {
    uuid id PK
    uuid user_id FK
    app_role role "admin | user"
  }
  AI_WALLETS {
    uuid user_id PK
    int balance "domyślnie 3"
  }
  CLIENT_VISUALIZATIONS {
    uuid id PK
    uuid user_id FK
    text image_path UK "bucket client-visualizations"
    text style_name
    timestamptz expires_at "created_at + 7 dni"
  }
  LASH_STYLES {
    uuid id PK
    text slug UK
    text name
    int sort_order
  }
  SALONS {
    uuid id PK
    uuid owner_id FK
    text name
    text city
    text address
    text description
    int deposit_percent "0-100"
  }
  SALON_PHOTOS {
    uuid id PK
    uuid salon_id FK
    text url
    text style_slug
    text custom_style
    text photo_kind
    bool client_consent
  }
  SALON_EMPLOYEES {
    uuid id PK
    uuid salon_id FK
    text name
    text role
    text avatar_url
  }
  SALON_SERVICES {
    uuid id PK
    uuid salon_id FK
    text name
    text price
    int price_cents
    int duration_min
  }
  SALON_BOOKING_HOURS {
    uuid salon_id PK
    int weekday PK
    int opens_min
    int closes_min
    bool enabled
  }
  APPOINTMENTS {
    uuid id PK
    uuid salon_id FK
    uuid employee_id FK
    uuid service_id FK
    uuid client_id
    text client_name
    text client_phone
    timestamptz starts_at
    int duration_min
    text status "confirmed | cancelled | completed"
    text price_snapshot
    int deposit_cents
    text deposit_status
    timestamptz completed_at
    timestamptz confirmation_sent_for "e-mail wysłany dla tego terminu"
  }
  PAYMENT_ORDERS {
    uuid id PK
    uuid user_id
    text kind "ai_pack | deposit"
    text status "pending | paid | cancelled"
    text stripe_session_id UK
    int amount
    uuid salon_id FK
    uuid appointment_id FK
    jsonb booking
  }
  SALON_SUBSCRIPTIONS {
    uuid salon_id PK
    text status "trialing | active | ..."
    timestamptz trial_ends_at
    text stripe_subscription_id
  }
  SALON_CLIENTS {
    uuid id PK
    uuid salon_id FK
    uuid client_id
    text client_name
    text client_phone "UK z salon_id"
    text client_email
  }
  LASH_MAPPINGS {
    uuid id PK
    uuid salon_client_id FK
    uuid appointment_id FK
    int inner_mm "4-20"
    int center_mm "4-20"
    int outer_mm "4-20"
    text curl
  }
  HEALTH_CONSENTS {
    uuid id PK
    uuid salon_client_id FK
    jsonb answers
    text signature_data
    bool photo_consent
    text consent_version
  }
  SALON_REVIEWS {
    uuid id PK
    uuid appointment_id FK "UK"
    uuid salon_id FK
    int rating "1-5"
    text comment
  }
  SALON_PHOTO_LASH_PROFILES {
    uuid photo_id PK "FK salon_photos"
    text url "aktualność cache"
    text model "aktualność cache"
    jsonb profile "styl, length_peak, długość, gęstość, skręt, faktura"
  }
  CALENDAR_CONNECTIONS {
    uuid salon_id PK
    uuid feed_token UK
    text import_url
    timestamptz last_synced_at
  }
  EXTERNAL_BUSY_BLOCKS {
    uuid id PK
    uuid salon_id FK
    text external_uid "UK z salon_id"
    timestamptz starts_at
    timestamptz ends_at
  }
```

`LASH_STYLES` to słownik efektów (bez relacji kluczem obcym – zdjęcia portfolio odwołują się do niego przez `style_slug`).

## Funkcje bazy danych (RPC) i triggery

| Nazwa | Rodzaj | Opis |
|---|---|---|
| `has_role(user, role)` | funkcja | Sprawdza rolę; używana w politykach RLS. |
| `owns_salon(salon_id)` | funkcja | Czy zalogowany użytkownik jest zaakceptowanym właścicielem salonu. |
| `handle_new_user()` | trigger na `auth.users` | Tworzy profil (salon: status `pending`; klientka: `approved` od migracji 0009) i portfel z 3 kredytami AI. |
| `booking_salons()` | RPC | Lista salonów zaakceptowanych kont. |
| `booking_slots(salon, usługa, pracownik, dzień)` | RPC | Wolne terminy co 15 min z uwzględnieniem godzin, wizyt i zajętości zewnętrznej. |
| `book_appointment_v2(...)` | RPC | Rezerwacja lub zmiana terminu z blokadą `pg_advisory_xact_lock`. |
| `validate_appointment_booking()` | trigger | Ostatnia linia obrony przed kolizją, także dla wpisów ręcznych salonu. |
| `my_appointments()`, `cancel_my_appointment(id)` | RPC | Wizyty klientki i ich anulowanie. |
| `consume_ai_credit()`, `refund_ai_credit(user)` | RPC | Pobranie i zwrot kredytu wizualizacji. |
| `finalize_paid_booking(order)`, `claim_paid_ai_pack(order)` | RPC | Idempotentne zaksięgowanie opłaconego zamówienia. |
| `submit_review(wizyta, ocena, komentarz)` | RPC | Opinia tylko po zrealizowanej wizycie. |
| `set_visualization_expiry()` | trigger na `client_visualizations` | Ustawia `expires_at` na 7 dni od zapisu (niezależnie od tego, co wyśle przeglądarka). |
| `sync_salon_client()` | trigger | Tworzy/aktualizuje kartę klientki przy rezerwacji. |
| `replace_external_busy_blocks(salon, events)` | RPC | Podmiana bloków zajętości po synchronizacji kalendarza. |
| kolumna `appointments.confirmation_sent_for` | migracja 0011 | Pozwala wysłać e-mail z potwierdzeniem raz na termin wizyty. |

## Historia migracji

| Migracja | Zawartość |
|---|---|
| 0000 | Schemat początkowy: `salons`, `lash_styles`, `user_roles`, `has_role()`. |
| 0001 | Profile z akceptacją kont (`pending`/`approved`/`rejected`), dane firmy i NIP. |
| 0002 | Panel salonu: pracownicy, zdjęcia portfolio, wizyty, `owns_salon()`. |
| 0003 | Usługi salonu, zdjęcia pracowników. |
| 0004 | Rezerwacje klientek: godziny rezerwacji, `booking_slots`, rezerwacja, anulowanie, trigger kolizji. |
| 0005 | Pola publicznego profilu salonu. |
| 0006 | Płatności, abonamenty, portfele kredytów AI. |
| 0007 | Zabezpieczenia płatności, indeksy, idempotentne zaksięgowanie pakietu AI. |
| 0008 | Karty klientek, mapy rzęs, zgody, opinie, synchronizacja kalendarza, blokada kolizji. |
| 0009 | Automatyczna akceptacja kont klientek. |
| 0010 | Wizualizacje klientek na 7 dni (tabela + prywatny bucket). |
| 0011 | E-maile z potwierdzeniem wizyty (`confirmation_sent_for`). |
| 0012 | Cache profili rzęs zdjęć portfolio (`salon_photo_lash_profiles`). |

## Polityki dostępu (RLS) – skrót

Pełny opis ról i zabezpieczeń: [bezpieczenstwo.md](bezpieczenstwo.md).

| Tabela | Odczyt | Zapis |
|---|---|---|
| `lash_styles`, `salons`, `salon_photos`, `salon_employees`, `salon_services`, `salon_booking_hours`, `salon_reviews` (zapis tylko przez `submit_review`) | wszyscy | właściciel salonu (`owns_salon`) lub admin |
| `profiles`, `ai_wallets`, `payment_orders` | właściciel rekordu lub admin | tylko funkcje serwerowe / RPC |
| `appointments` | właściciel salonu lub admin; klientka przez RPC | właściciel salonu; klientka przez RPC |
| `salon_clients`, `lash_mappings`, `health_consents`, `calendar_connections` | właściciel salonu lub admin | właściciel salonu lub admin |
| `salon_photo_lash_profiles` (cache cech rzęs zdjęć portfolio) | tylko funkcje serwerowe (`match-salons`) | tylko funkcje serwerowe |
| `client_visualizations` (+ pliki w prywatnym buckecie `client-visualizations`) | tylko klientka, i tylko przed `expires_at` | klientka zapisuje i usuwa własne; wygasłe usuwa funkcja `lash-tryon` |
