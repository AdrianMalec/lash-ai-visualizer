# Narzędzia AI użyte w projekcie

Ta nota opisuje, w jaki sposób narzędzia sztucznej inteligencji zostały wykorzystane przy tworzeniu projektu, oddzielnie od AI, które jest funkcją samej aplikacji. Informacje wynikają z historii repozytorium i plików w nim zawartych.

## AI jako narzędzie wytwórcze

### Lovable (generowanie kodu aplikacji)

**Projekt powstał w Lovable.** Aplikacja była tworzona i rozwijana na platformie [Lovable](https://lovable.dev), która generuje i modyfikuje kod na podstawie poleceń w języku naturalnym. Świadczą o tym:

- autorstwo commitów: wszystkie commity od szablonu `vite_react_shadcn_ts` (kwiecień 2026) do grudnia 2026 są zapisane przez konta `gpt-engineer-app[bot]` i `Lovable`; historia nie była przepisywana,
- pliki robocze agenta Lovable: `AGENTS.md`, `roadmap.md`, `.lovable/north-star/north-star.md`,
- zależności i wtyczki Lovable, które były w `package.json` i `vite.config.ts` do grudnia 2026 (`lovable-tagger`, `@lovable.dev/*`) – widoczne w historii repozytorium.

W grudniu 2026 projekt został przeniesiony na wersję lokalną, niezależną od infrastruktury Lovable (opis niżej). Zmiana dotyczyła wyłącznie zależności technicznych: kod aplikacji wygenerowany w Lovable pozostał, a pliki robocze agenta Lovable (`AGENTS.md`, `roadmap.md`, `.lovable/`) celowo zostały w repozytorium jako ślad sposobu powstania projektu.

### Claude (dokumentacja, testy, porządki – grudzień 2026)

Za pomocą Claude (Anthropic, przez Claude Code) przygotowano:

- README i dokumentację w katalogu `docs/` (wymagania, przypadki użycia, architektura, model danych, testy, uruchomienie – w tym diagramy Mermaid). Opisy powstały na podstawie analizy kodu i migracji w repozytorium,
- rozbudowę testów jednostkowych z 21 do 80 oraz poprawkę błędu w rozwijaniu wydarzeń cyklicznych iCal (`BYDAY`), który te testy wykryły,
- wydzielenie walidacji NIP do osobnego modułu (`verify-nip/nip.ts`), żeby można ją było testować,
- usunięcie pliku `.env` z repozytorium i dodanie `.env.example`,
- przeniesienie projektu na wersję lokalną, bez zależności od Lovable: usunięcie pakietów `lovable-tagger` i `@lovable.dev/*` oraz kodu, który z nich korzystał (logowanie OAuth przez Lovable, przekazywanie sesji w podglądzie edytora Lovable), zastąpienie Lovable AI Gateway bezpośrednimi wywołaniami Google Gemini API z własnym kluczem, logowanie Google/Apple przez Supabase Auth, konfiguracja lokalnego Supabase (`supabase/config.toml`, skrypty `db:start`, `db:migrate`, `functions:serve`) i instrukcja w [uruchomienie.md](uruchomienie.md).

- aktualizację dokumentacji do stanu kodu z grudnia 2026 (diagramy sekwencji, `bezpieczenstwo.md`, opis ewaluacji dopasowania) oraz plan rozdziałów pracy z materiałem i źródłami do sprawdzenia (`plan-pracy.md`) – bez tekstu rozdziałów,
- funkcje dodane w grudniu 2026: symulowaną bramkę płatności, e-maile o wizytach, statusy wizyt w panelu salonu, sprawdzanie NIP działające lokalnie (`NIP_VERIFY_MODE`), zapisywanie i porównywanie wizualizacji oraz przebudowę dopasowania salonów (profil cech, cache, jedno porównanie wizualne) wraz z jej ewaluacją; zdjęcia portfolio do seeda i wizualizacje testowe wygenerowano modelem Gemini.

Te zmiany są w commitach oznaczonych linią `Co-Authored-By: Claude`.

## AI jako funkcja aplikacji

| Funkcja | Model / usługa | Gdzie |
|---|---|---|
| Nałożenie stylizacji rzęs na zdjęcie | Google Gemini API, modele generujące obraz (`gemini-3.1-flash-image`, `gemini-3-pro-image`) | `supabase/functions/lash-tryon` |
| Porównanie wizualizacji ze zdjęciami portfolio salonów | Google Gemini API, model multimodalny (`gemini-3.6-flash`) | `supabase/functions/match-salons` |

Do grudnia 2026 obie funkcje korzystały też z Lovable AI Gateway (`lash-tryon` zapasowo, `match-salons` w całości, z modelem dostępnym przez bramkę). Od przeniesienia na wersję lokalną łączą się bezpośrednio z Google Gemini API przy użyciu klucza `GEMINI_API_KEY`.

## Wkład autora

> **Do uzupełnienia przez autora pracy.** Opisz własnymi słowami, co zrobiłeś samodzielnie, np.: pomysł i zakres systemu, sformułowanie wymagań i poleceń dla narzędzi AI, decyzje projektowe, weryfikacja i poprawianie wygenerowanego kodu, testy ręczne, konfiguracja usług (Supabase, Stripe, klucze AI), praca z danymi testowymi.

## Zasady przyjęte przy korzystaniu z AI

- Kod i dokumenty wygenerowane przez AI były przeglądane przed włączeniem do projektu; wyniki testów i opisy w dokumentacji odnoszą się do faktycznego stanu kodu.
- Znane ograniczenia i błędy zostały opisane wprost ([architektura.md](architektura.md#znane-ograniczenia), [testy.md](testy.md)), zamiast je ukrywać.
- Historia repozytorium i autorstwo commitów nie były modyfikowane.
