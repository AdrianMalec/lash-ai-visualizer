# Architecture
- Real salon matching runs in the authenticated `match-salons` edge function and compares actual approved-salon portfolio photographs with the approved visualization; legacy numeric portfolio ratings must not participate in ranking.
- Matching domain rules live beside the edge function and are shared with frontend types and focused tests to prevent simulated or ineligible results.
- The matching flow keeps the approved visualization in browser memory and does not persist it. Generated visualizations are saved to the client's own profile (`client_visualizations` + private `client-visualizations` bucket, folder `<user_id>/`) for 7 days only: the database sets `expires_at`, RLS hides expired rows and files, and `lash-tryon` purges expired rows and files.
- The try-on keeps the uploaded photo's full frame: the client pads it to the nearest Gemini-supported aspect ratio, sends that ratio as `imageConfig.aspectRatio`, and crops the original area back out of the result.
- Client bookings use security-definer RPCs with explicit authentication and ownership checks; availability exposes only free slots, not other clients' details.
- Booking slots follow salon-configured hours in Europe/Warsaw; a shared transaction lock and appointment validation trigger prevent conflicts for both client and salon writes.
- Online bookings and manual salon appointments share the appointments table; cancellation preserves history and prices are snapshotted at confirmation.
- Booking confirmation emails are sent only by the `send-booking-confirmation` edge function over SMTP configured by `SMTP_*` env (default: local Mailpit at `inbucket:1025`); `appointments.confirmation_sent_for` makes it send once per start time. A failed email never undoes a booking.
