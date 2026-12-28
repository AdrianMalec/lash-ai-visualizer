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

const assets = new URL("./seed-assets/", import.meta.url);

const STYLES = [
  { slug: "classic", name: "Classic 1:1", description: "Naturalne podkreślenie – jedno włókno na jedną rzęsę.", sort_order: 1 },
  { slug: "volume", name: "Mega Volume", description: "Gęste, puszyste kępki 5D–8D, efekt glamour.", sort_order: 2 },
  { slug: "cateye", name: "Cat Eye", description: "Najdłuższe rzęsy w zewnętrznym kąciku, uniesione spojrzenie.", sort_order: 3 },
  { slug: "doll", name: "Doll Look", description: "Najdłuższe rzęsy na środku oka, otwarte, słodkie spojrzenie.", sort_order: 4 },
  { slug: "fox", name: "Fox Eye", description: "Wydłużona, pozioma linia oka w stylu editorial.", sort_order: 5 },
  { slug: "wet", name: "Wet Look", description: "Rozdzielone, błyszczące „kolce” rzęs.", sort_order: 6 },
];

// Oferta: każdy salon dostaje część tej listy (indeksy w `services`), z cenami przeliczonymi przez priceFactor.
const SERVICES = [
  { name: "Przedłużanie klasyczne 1:1", description: "Pierwsza aplikacja, naturalny efekt. Jedno włókno na jedną rzęsę.", price: 150, duration_min: 120 },
  { name: "Objętość 2D–3D", description: "Lekkie kępki, wyraźnie gęstsze rzęsy, nadal naturalnie.", price: 190, duration_min: 150 },
  { name: "Mega volume 5D–8D", description: "Gęste, puszyste kępki – efekt glamour.", price: 230, duration_min: 180 },
  { name: "Wet look / Kim K", description: "Rozdzielone „kolce” i błyszczący efekt mokrych rzęs.", price: 210, duration_min: 150 },
  { name: "Fox eye / cat eye", description: "Wydłużona linia oka, najdłuższe rzęsy w zewnętrznym kąciku.", price: 220, duration_min: 160 },
  { name: "Uzupełnienie do 2 tygodni", description: "Uzupełnienie stylizacji wykonanej w salonie.", price: 110, duration_min: 75 },
  { name: "Uzupełnienie do 3 tygodni", description: "Uzupełnienie stylizacji wykonanej w salonie.", price: 130, duration_min: 90 },
  { name: "Lifting i laminacja rzęs", description: "Podkręcenie naturalnych rzęs z farbką i odżywką.", price: 140, duration_min: 60 },
  { name: "Henna i regulacja brwi", description: "Henna pudrowa i regulacja pęsetą.", price: 70, duration_min: 45 },
  { name: "Zdjęcie stylizacji", description: "Bezpieczne zdjęcie rzęs z pielęgnacją.", price: 50, duration_min: 30 },
];

// Nazwy usług z pierwszej wersji seeda – usuwane, żeby nie dublowały nowej oferty.
const LEGACY_SERVICE_NAMES = ["Mega volume", "Uzupełnienie (do 3 tygodni)"];

// Zdjęcia portfolio są w scripts/seed-assets: wygenerowane (Gemini) zdjęcia poglądowe stylizacji,
// po kilka na styl, żeby dopasowanie salonów miało wyraźnie różne prace do porównania.
// Okładki to warianty zdjęć z src/assets.
// Nazwa pliku zaczyna się od stylu: classic, volume, cateye, doll, fox, wet.
export const SALONS = [
  {
    email: "glamour.warszawa@example.com", name: "Glamour Lash Studio", city: "Warszawa",
    address: "ul. Mokotowska 12, 00-561 Warszawa", stylist: "Anna Kowalska",
    description: "Studio stylizacji rzęs w centrum Warszawy. Specjalizujemy się w objętości i efektach glamour.",
    priceFactor: 1.2, deposit_percent: 0, cover: "cover-1.jpg",
    services: [0, 1, 2, 3, 6, 7, 9],
    photos: [["volume-1.jpg", "Mega volume 6D"], ["volume-2.jpg", "Objętość 5D"], ["volume-3.jpg", "Glamour volume"], ["wet-1.jpg", "Wet look"], ["cateye-1.jpg", "Cat eye z objętością"]],
    team: [["Anna Kowalska", "Właścicielka, master stylistka"], ["Julia Nowak", "Stylistka rzęs"], ["Zofia Mazur", "Młodsza stylistka"]],
  },
  {
    email: "rzesowa.krakow@example.com", name: "Rzęsowa Pracownia", city: "Kraków",
    address: "ul. Floriańska 8, 31-019 Kraków", stylist: "Magdalena Wiśniewska",
    description: "Kameralna pracownia przy Rynku. Stawiamy na naturalne stylizacje 1:1 i efekt doll.",
    priceFactor: 1, deposit_percent: 0, cover: "cover-2.jpg",
    services: [0, 1, 5, 6, 7, 8],
    photos: [["classic-1.jpg", "Klasyczne 1:1"], ["classic-2.jpg", "Naturalne 1:1, skręt C"], ["classic-3.jpg", "Klasyczne 1:1"], ["doll-1.jpg", "Doll look"]],
    team: [["Magdalena Wiśniewska", "Stylistka rzęs"], ["Ewa Kamińska", "Stylistka brwi i rzęs"]],
  },
  {
    email: "atelier.gdansk@example.com", name: "Lash Atelier Gdańsk", city: "Gdańsk",
    address: "ul. Długa 20, 80-827 Gdańsk", stylist: "Karolina Zielińska",
    description: "Atelier rzęs na Głównym Mieście. Fox eye, cat eye i stylizacje editorial. Rezerwacja z zadatkiem 20%.",
    priceFactor: 1.1, deposit_percent: 20, cover: "cover-3.jpg",
    services: [0, 1, 4, 6, 7],
    photos: [["fox-1.jpg", "Fox eye"], ["fox-2.jpg", "Fox eye, skręt L"], ["cateye-2.jpg", "Cat eye"], ["cateye-3.jpg", "Cat eye wispy"], ["classic-2.jpg", "Naturalne 1:1"]],
    team: [["Karolina Zielińska", "Master stylistka"], ["Ola Lewandowska", "Stylistka rzęs"]],
  },
  {
    email: "volumebar.wroclaw@example.com", name: "Volume Bar Wrocław", city: "Wrocław",
    address: "Rynek 5, 50-106 Wrocław", stylist: "Natalia Wójcik",
    description: "Szybkie i trwałe stylizacje objętościowe oraz modny wet look.",
    priceFactor: 0.9, deposit_percent: 0, cover: "cover-4.jpg",
    services: [1, 2, 3, 5, 6, 9],
    photos: [["volume-4.jpg", "Objętość 4D"], ["volume-2.jpg", "Mega volume"], ["wet-2.jpg", "Wet look"], ["wet-3.jpg", "Kim K spikes"]],
    team: [["Natalia Wójcik", "Stylistka rzęs"]],
  },
  {
    email: "beauty.poznan@example.com", name: "Lash & Brow Poznań", city: "Poznań",
    address: "ul. Półwiejska 30, 61-888 Poznań", stylist: "Weronika Kaczmarek",
    description: "Rzęsy i brwi w jednym miejscu. Naturalne 1:1, lifting i henna.",
    priceFactor: 0.85, deposit_percent: 0, cover: "cover-5.jpg",
    services: [0, 1, 5, 6, 7, 8],
    photos: [["classic-3.jpg", "Klasyczne 1:1"], ["classic-1.jpg", "Naturalny efekt"], ["doll-2.jpg", "Doll 1:1"], ["cateye-4.jpg", "Delikatny cat eye"]],
    team: [["Weronika Kaczmarek", "Stylistka rzęs i brwi"], ["Paulina Dąbrowska", "Stylistka rzęs"]],
  },
  {
    email: "foxeye.lodz@example.com", name: "Fox Eye Studio", city: "Łódź",
    address: "ul. Piotrkowska 101, 90-425 Łódź", stylist: "Aleksandra Pawlak",
    description: "Wydłużone, uniesione spojrzenie: fox eye, cat eye i stylizacje editorial.",
    priceFactor: 0.95, deposit_percent: 0, cover: "cover-6.jpg",
    services: [0, 2, 4, 6, 9],
    photos: [["fox-3.jpg", "Fox eye"], ["fox-4.jpg", "Fox eye editorial"], ["cateye-4.jpg", "Cat eye"], ["cateye-1.jpg", "Cat eye z objętością"]],
    team: [["Aleksandra Pawlak", "Master stylistka"]],
  },
  {
    email: "wetlook.katowice@example.com", name: "Wet Look Lounge", city: "Katowice",
    address: "ul. Mariacka 15, 40-014 Katowice", stylist: "Klaudia Grabowska",
    description: "Trendy z Instagrama: wet look, Kim K i anime lashes.",
    priceFactor: 0.9, deposit_percent: 0, cover: "cover-2.jpg",
    services: [1, 2, 3, 5, 6],
    photos: [["wet-4.jpg", "Wet look"], ["wet-1.jpg", "Kim K"], ["wet-3.jpg", "Anime lashes"], ["volume-3.jpg", "Mega volume"]],
    team: [["Klaudia Grabowska", "Stylistka rzęs"], ["Nikola Jabłońska", "Stylistka rzęs"]],
  },
  {
    email: "dollhouse.szczecin@example.com", name: "Doll House Lashes", city: "Szczecin",
    address: "al. Wojska Polskiego 40, 70-475 Szczecin", stylist: "Martyna Król",
    description: "Słodkie, otwarte spojrzenie – doll look i naturalne objętości.",
    priceFactor: 0.8, deposit_percent: 0, cover: "cover-3.jpg",
    services: [0, 1, 5, 6, 7],
    photos: [["doll-3.jpg", "Doll look"], ["doll-4.jpg", "Doll volume"], ["doll-1.jpg", "Doll 2D"], ["classic-2.jpg", "Klasyczne 1:1"]],
    team: [["Martyna Król", "Stylistka rzęs"]],
  },
];

export const CLIENT = { email: "klientka@example.com", credits: 20 };

const formatPrice = (zl) => `${zl} zł`;

function localKeys() {
  try {
    // shell: na Windows `npx` to plik npx.cmd, którego execFileSync bez powłoki nie znajdzie.
    const out = execFileSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: true });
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
    price: `od ${formatPrice(Math.round((150 * s.priceFactor) / 5) * 5)}`, image_url: coverUrl, deposit_percent: s.deposit_percent, owner_id: ownerId,
  };
  let salon = must(await db.from("salons").select("id").eq("owner_id", ownerId).maybeSingle(), "salon");
  if (salon) must(await db.from("salons").update(fields).eq("id", salon.id), "salon");
  else salon = must(await db.from("salons").insert({ ...fields, rating: 5, portfolio: {} }).select("id").single(), "salon");
  const salonId = salon.id;

  const periodEnd = new Date(Date.now() + 365 * 86400000).toISOString();
  must(await db.from("salon_subscriptions").upsert({ salon_id: salonId, status: "active", current_period_end: periodEnd, updated_at: new Date().toISOString() }), "abonament");

  // Portfolio: pliki w folderze właściciela (wymaga tego dopasowanie salonów), adresy podpisane jak w panelu salonu.
  // Zdjęcia z poprzednich uruchomień seeda są zastępowane; zdjęcia dodane ręcznie zostają.
  const old = must(await db.from("salon_photos").select("id,url").eq("salon_id", salonId), "portfolio");
  const oldSeed = old.filter((p) => p.url.includes("/seed-portfolio-"));
  if (oldSeed.length) must(await db.from("salon_photos").delete().in("id", oldSeed.map((p) => p.id)), "portfolio");
  for (const [i, [file, caption]] of s.photos.entries()) {
    const path = `${ownerId}/seed-portfolio-${i + 1}.jpg`;
    await upload(db, path, file);
    const signed = must(await db.storage.from("salon-media").createSignedUrl(path, 60 * 60 * 24 * 365 * 10), "podpis portfolio");
    must(await db.from("salon_photos").insert({ salon_id: salonId, url: signed.signedUrl, style_slug: file.split("-")[0], caption }), "zdjęcie portfolio");
  }

  // Oferta z seeda jest zastępowana przy każdym uruchomieniu (także nazwy z wcześniejszej wersji seeda);
  // usługi dodane ręcznie w panelu salonu zostają.
  const seedNames = [...SERVICES.map((x) => x.name), ...LEGACY_SERVICE_NAMES];
  must(await db.from("salon_services").delete().eq("salon_id", salonId).in("name", seedNames), "usługi");
  const newServices = s.services.map((i) => SERVICES[i]).map((x) => {
    const zl = Math.round((x.price * s.priceFactor) / 5) * 5;
    return { salon_id: salonId, name: x.name, description: x.description, price: formatPrice(zl), price_cents: zl * 100, duration_min: x.duration_min };
  });
  must(await db.from("salon_services").insert(newServices), "usługi");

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
