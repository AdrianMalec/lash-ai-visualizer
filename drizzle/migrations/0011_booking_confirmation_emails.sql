-- Potwierdzenia wizyt e-mailem (funkcja send-booking-confirmation).
-- Termin, dla którego wysłano już maile: ten sam termin nie dostaje drugiego maila,
-- a po zmianie terminu (starts_at ≠ confirmation_sent_for) klientka i salon dostają nową wiadomość.
ALTER TABLE public.appointments ADD COLUMN confirmation_sent_for timestamptz;
--> statement-breakpoint
-- Istniejące wizyty traktujemy jako już potwierdzone, żeby nie wysyłać zaległych maili.
UPDATE public.appointments SET confirmation_sent_for = starts_at WHERE client_id IS NOT NULL;
