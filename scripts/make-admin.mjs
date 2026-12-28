// Nadaje rolę administratora istniejącemu kontu i oznacza je jako zaakceptowane.
// Użycie: npm run db:make-admin -- adres@email.pl
// Domyślnie łączy się z lokalnym Supabase; dla innej bazy ustaw DATABASE_URL.
import postgres from "postgres";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Podaj adres e-mail: npm run db:make-admin -- adres@email.pl");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { onnotice: () => {} });
try {
  const users = await sql`select id from auth.users where lower(email) = ${email}`;
  if (!users.length) {
    console.error(`Nie ma konta ${email}. Najpierw zarejestruj się w aplikacji.`);
    process.exitCode = 1;
  } else {
    const id = users[0].id;
    await sql.begin(async (tx) => {
      await tx`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${id}`;
      await tx`update public.profiles set status = 'approved' where id = ${id}`;
      await tx`insert into public.user_roles (user_id, role) values (${id}, 'admin') on conflict (user_id, role) do nothing`;
    });
    console.log(`Gotowe: ${email} jest administratorem. Wyloguj się i zaloguj ponownie.`);
  }
} catch (e) {
  console.error("Nie udało się nadać roli:", e.message);
  console.error("Sprawdź, czy Supabase działa (npm run db:start) i czy migracje są wgrane (npm run db:migrate).");
  process.exitCode = 1;
} finally {
  await sql.end();
}
