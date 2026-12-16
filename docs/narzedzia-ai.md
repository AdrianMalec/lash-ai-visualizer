# Narzędzia AI użyte w projekcie

Ta nota opisuje, w jaki sposób narzędzia sztucznej inteligencji zostały wykorzystane przy tworzeniu projektu, oddzielnie od AI, które jest funkcją samej aplikacji. Informacje wynikają z historii repozytorium i plików w nim zawartych.

## AI jako narzędzie wytwórcze

### Lovable (generowanie kodu aplikacji)

Aplikacja była rozwijana na platformie [Lovable](https://lovable.dev), która generuje i modyfikuje kod na podstawie poleceń w języku naturalnym. Świadczą o tym:

- autorstwo commitów: wszystkie commity od szablonu `vite_react_shadcn_ts` (kwiecień 2026) do grudnia 2026 są zapisane przez konta `gpt-engineer-app[bot]` i `Lovable`; historia nie była przepisywana,
- pliki robocze agenta Lovable: `AGENTS.md`, `roadmap.md`, `.lovable/north-star/north-star.md`,
- zależności i wtyczki Lovable w `package.json` i `vite.config.ts` (`lovable-tagger`, `@lovable.dev/*`).

### Claude (dokumentacja, testy, porządki – grudzień 2026)

Za pomocą Claude (Anthropic, przez Claude Code) przygotowano:

- README i dokumentację w katalogu `docs/` (wymagania, przypadki użycia, architektura, model danych, testy, uruchomienie – w tym diagramy Mermaid). Opisy powstały na podstawie analizy kodu i migracji w repozytorium,
- rozbudowę testów jednostkowych z 21 do 80 oraz poprawkę błędu w rozwijaniu wydarzeń cyklicznych iCal (`BYDAY`), który te testy wykryły,
- wydzielenie walidacji NIP do osobnego modułu (`verify-nip/nip.ts`), żeby można ją było testować,
- usunięcie pliku `.env` z repozytorium i dodanie `.env.example`.

Te zmiany są w commitach oznaczonych linią `Co-Authored-By: Claude`.

## AI jako funkcja aplikacji

| Funkcja | Model / usługa | Gdzie |
|---|---|---|
| Nałożenie stylizacji rzęs na zdjęcie | Google Gemini (modele generujące obraz), zapasowo przez Lovable AI Gateway | `supabase/functions/lash-tryon` |
| Porównanie wizualizacji ze zdjęciami portfolio salonów | model multimodalny przez Lovable AI Gateway | `supabase/functions/match-salons` |

## Wkład autora

> **Do uzupełnienia przez autora pracy.** Opisz własnymi słowami, co zrobiłeś samodzielnie, np.: pomysł i zakres systemu, sformułowanie wymagań i poleceń dla narzędzi AI, decyzje projektowe, weryfikacja i poprawianie wygenerowanego kodu, testy ręczne, konfiguracja usług (Supabase, Stripe, klucze AI), praca z danymi testowymi.

## Zasady przyjęte przy korzystaniu z AI

- Kod i dokumenty wygenerowane przez AI były przeglądane przed włączeniem do projektu; wyniki testów i opisy w dokumentacji odnoszą się do faktycznego stanu kodu.
- Znane ograniczenia i błędy zostały opisane wprost ([architektura.md](architektura.md#znane-ograniczenia), [testy.md](testy.md)), zamiast je ukrywać.
- Historia repozytorium i autorstwo commitów nie były modyfikowane.
