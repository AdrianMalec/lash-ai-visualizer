// Przykładowe dane do lokalnych testów: salony (konta, portfolio, usługi, zespół, godziny),
// testowa klientka i słownik stylizacji. Skrypt można uruchamiać wielokrotnie – nie tworzy duplikatów
// i przywraca hasła testowe.
// Użycie: npm run db:seed   (wymaga działającego `npm run db:start` i wgranych migracji)
// Inna baza niż lokalna: ustaw SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

export const SALON_PASSWORD = "SalonTest123!";
export const CLIENT_PASSWORD = "KlientkaTest123!";

const assets = new URL("../src/assets/", import.meta.url);

const STYLES = [
  { slug: "classic", name: "Classic 1:1", description: "Naturalne podkreślenie – jedno włókno na jedną rzęsę.", sort_order: 1 },
  { slug: "volume", name: "Mega Volume", description: "Gęste, puszyste kępki 5D–8D, efekt glamour.", sort_order: 2 },
  { slug: "cateye", name: "Cat Eye", description: "Najdłuższe rzęsy w zewnętrznym kąciku, uniesione spojrzenie.", sort_order: 3 },
  { slug: "doll", name: "Doll Look", description: "Najdłuższe rzęsy na środku oka, otwarte, słodkie spojrzenie.", sort_order: 4 },
  { slug: "fox", name: "Fox Eye", description: "Wydłużona, pozioma linia oka w stylu editorial.", sort_order: 5 },
  { slug: "wet", name: "Wet Look", description: "Rozdzielone, błyszczące „kolce” rzęs.", sort_order: 6 },
];

const SERVICES = [
  { name: "Przedłużanie klasyczne 1:1", description: "Pierwsza aplikacja, naturalny efekt.", price: 150, duration_min: 120 },
  { name: "Objętość 2D–3D", description: "Lekkie kępki, wyraźnie gęstsze rzęsy.", price: 190, duration_min: 150 },
  { name: "Mega volume", description: "Kępki 5D–8D, efekt glamour.", price: 230, duration_min: 180 },
  { name: "Uzupełnienie (do 3 tygodni)", description: "Uzupełnienie stylizacji wykonanej w salonie.", price: 120, duration_min: 90 },
  { name: "Lifting i laminacja rzęs", description: "Podkręcenie naturalnych rzęs z farbką.", price: 140, duration_min: 60 },
];

export const SALONS = [
  {
    email: "glamour.warszawa@example.com",
    name: "Glamour Lash Studio",
    city: "Warszawa",
    address: "ul. Mokotowska 12, 00-561 Warszawa",
    stylist: "Anna Kowalska",
    description: "Studio stylizacji rzęs w centrum Warszawy. Specjalizujemy się w objętości i efektach glamour.",
    priceFactor: 1.2,
    deposit_percent: 0,
    cover: "salon-1.jpg",
    photos: [["lash-volume.jpg", "volume", "Mega volume 6D"], ["lash-cateye.jpg", "cateye", "Cat eye z objętością"], ["lash-wet.jpg", "wet", "Wet look"]],
    team: [["Anna Kowalska", "Właścicielka, master stylistka"], ["Julia Nowak", "Stylistka rzęs"]],
  },
  {
    email: "rzesowa.krakow@example.com",
    name: "Rzęsowa Pracownia",
    city: "Kraków",
    address: "ul. Floriańska 8, 31-019 Kraków",
    stylist: "Magdalena Wiśniewska",
    description: "Kameralna pracownia przy Rynku. Stawiamy na naturalne stylizacje 1:1 i efekt doll.",
    priceFactor: 1,
    deposit_percent: 0,
    cover: "salon-2.jpg",
    photos: [["lash-classic.jpg", "classic", "Klasyczne 1:1"], ["lash-doll.jpg", "doll", "Doll look"]],
    team: [["Magdalena Wiśniewska", "Stylistka rzęs"]],
  },
  {
    email: "atelier.gdansk@example.com",
    name: "Lash Atelier Gdańsk",
    city: "Gdańsk",
    address: "ul. Długa 20, 80-827 Gdańsk",
    stylist: "Karolina Zielińska",
    description: "Atelier rzęs na Głównym Mieście. Fox eye, cat eye i stylizacje editorial. Rezerwacja z zadatkiem 20%.",
    priceFactor: 1.1,
    deposit_percent: 20,
    cover: "salon-3.jpg",
    photos: [["lash-fox.jpg", "fox", "Fox eye"], ["lash-cateye.jpg", "cateye", "Cat eye"], ["lash-classic.jpg", "classic", "Naturalne 1:1"]],
    team: [["Karolina Zielińska", "Master stylistka"], ["Ola Lewandowska", "Stylistka rzęs"]],
  },
  {
    email: "volumebar.wroclaw@example.com",
    name: "Volume Bar Wrocław",
    city: "Wrocław",
    address: "Rynek 5, 50-106 Wrocław",
    stylist: "Natalia Wójcik",
    description: "Szybkie i trwałe stylizacje objętościowe oraz modny wet look.",
    priceFactor: 0.9,
    deposit_percent: 0,
    cover: "salon-1.jpg",
    photos: [["lash-volume.jpg", "volume", "Objętość 4D"], ["lash-wet.jpg", "wet", "Wet look"], ["lash-doll.jpg", "doll", "Doll volume"]],
    team: [["Natalia Wójcik", "Stylistka rzęs"]],
  },
];

export const CLIENT = { email: "klientka@example.com", credits: 20 };

const formatPrice = (zl) => `${zl} zł`;

function localKeys() {
  try {
    const out = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const s = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    return { url: s.API_URL, key: s.SERVICE_ROLE_KEY ?? s.SECRET_KEY };
  } catch {
    return {};
  }
}

const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

async function findUser(db, email) {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
}

async function ensureUser(db, email, password, metadata) {
  const existing = await findUser(db, email);
  if (existing) {
    must(await db.auth.admin.updateUserById(existing.id, { password, email_confirm: true }), `hasło ${email}`);
    return existing.id;
  }
  const created = must(await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata }), `konto ${email}`);
  return created.user.id;
}

async function upload(db, path, file) {
  const body = await readFile(fileURLToPath(new URL(file, assets)));
  must(await db.storage.from("salon-media").upload(path, body, { contentType: "image/jpeg", upsert: true }), `upload ${path}`);
}

async function seedSalon(db, s) {
  const ownerId = await ensureUser(db, s.email, SALON_PASSWORD, { account_type: "salon", company_name: s.name, city: s.city, address: s.address });
  must(await db.from("profiles").update({ status: "approved", account_type: "salon", company_name: s.name, city: s.city, address: s.address }).eq("id", ownerId), "profil");

  const coverPath = `${ownerId}/seed-cover.jpg`;
  await upload(db, coverPath, s.cover);
  const coverUrl = db.storage.from("salon-media").getPublicUrl(coverPath).data.publicUrl;
  const fields = {
    name: s.name, city: s.city, address: s.address, stylist: s.stylist, description: s.description,
    price: `od ${formatPrice(Math.round(150 * s.priceFactor))}`, image_url: coverUrl, deposit_percent: s.deposit_percent, owner_id: ownerId,
  };
  let salon = must(await db.from("salons").select("id").eq("owner_id", ownerId).maybeSingle(), "salon");
  if (salon) must(await db.from("salons").update(fields).eq("id", salon.id), "salon");
  else salon = must(await db.from("salons").insert({ ...fields, rating: 5, portfolio: {} }).select("id").single(), "salon");
  const salonId = salon.id;

  const periodEnd = new Date(Date.now() + 365 * 86400000).toISOString();
  must(await db.from("salon_subscriptions").upsert({ salon_id: salonId, status: "active", current_period_end: periodEnd, updated_at: new Date().toISOString() }), "abonament");

  // Portfolio: pliki w folderze właściciela (wymaga tego dopasowanie salonów), adresy podpisane jak w panelu salonu.
  const photos = must(await db.from("salon_photos").select("url").eq("salon_id", salonId), "portfolio");
  for (const [i, [file, style, caption]] of s.photos.entries()) {
    const path = `${ownerId}/seed-portfolio-${i + 1}.jpg`;
    await upload(db, path, file);
    if (photos.some((p) => p.url.includes(`/seed-portfolio-${i + 1}.jpg`))) continue;
    const signed = must(await db.storage.from("salon-media").createSignedUrl(path, 60 * 60 * 24 * 365 * 10), "podpis portfolio");
    must(await db.from("salon_photos").insert({ salon_id: salonId, url: signed.signedUrl, style_slug: style, caption }), "zdjęcie portfolio");
  }

  const services = must(await db.from("salon_services").select("name").eq("salon_id", salonId), "usługi");
  const newServices = SERVICES.filter((x) => !services.some((e) => e.name === x.name)).map((x) => {
    const zl = Math.round((x.price * s.priceFactor) / 5) * 5;
    return { salon_id: salonId, name: x.name, description: x.description, price: formatPrice(zl), price_cents: zl * 100, duration_min: x.duration_min };
  });
  if (newServices.length) must(await db.from("salon_services").insert(newServices), "usługi");

  const team = must(await db.from("salon_employees").select("name").eq("salon_id", salonId), "zespół");
  const newTeam = s.team.filter(([n]) => !team.some((e) => e.name === n)).map(([name, role]) => ({ salon_id: salonId, name, role }));
  if (newTeam.length) must(await db.from("salon_employees").insert(newTeam), "zespół");

  // Pon–pt 9:00–18:00, sob 10:00–15:00, niedziela zamknięte.
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    salon_id: salonId, weekday,
    opens_min: weekday === 6 ? 600 : 540,
    closes_min: weekday === 6 ? 900 : 1080,
    enabled: weekday !== 0,
  }));
  must(await db.from("salon_booking_hours").upsert(hours), "godziny");
  return salonId;
}

async function main() {
  const local = localKeys();
  const url = process.env.SUPABASE_URL ?? local.url;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? local.key;
  if (!url || !key) {
    console.error("Nie znaleziono lokalnego Supabase. Uruchom `npm run db:start` (albo ustaw SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY).");
    process.exit(1);
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  must(await db.from("lash_styles").upsert(STYLES, { onConflict: "slug", ignoreDuplicates: true }), "stylizacje");

  for (const s of SALONS) {
    await seedSalon(db, s);
    console.log(`✓ ${s.name} (${s.city}) – ${s.email}`);
  }

  const clientId = await ensureUser(db, CLIENT.email, CLIENT_PASSWORD, {});
  must(await db.from("profiles").update({ status: "approved" }).eq("id", clientId), "profil klientki");
  must(await db.from("ai_wallets").upsert({ user_id: clientId, balance: CLIENT.credits }), "wizualizacje klientki");
  console.log(`✓ Klientka testowa – ${CLIENT.email} (${CLIENT.credits} wizualizacji)`);

  console.log(`\nHasło salonów: ${SALON_PASSWORD}\nHasło klientki: ${CLIENT_PASSWORD}`);
}

main().catch((e) => {
  console.error("Seed nie powiódł się:", e.message);
  console.error("Sprawdź, czy Supabase działa (npm run db:start) i czy migracje są wgrane (npm run db:migrate).");
  process.exit(1);
});
