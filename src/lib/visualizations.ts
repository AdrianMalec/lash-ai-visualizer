import { supabase } from "@/integrations/supabase/client";

// Wizualizacje AI zapisane na profilu klientki. Baza ustawia wygaśnięcie na 7 dni od zapisu;
// po tym czasie wiersz i plik nie są już widoczne (RLS), a funkcja lash-tryon usuwa je z bazy i Storage.
export const VISUALIZATION_BUCKET = "client-visualizations";
export const VISUALIZATION_TTL_DAYS = 7;

export type SavedVisualization = {
  id: string;
  image_path: string;
  style: string;
  style_name: string;
  note: string;
  created_at: string;
  expires_at: string;
  url?: string;
};

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

/** Zapisuje wynik w prywatnym folderze klientki. Zwraca datę wygaśnięcia. */
export async function saveVisualization(input: { image: string; style: string; styleName: string; note: string }) {
  const { data: session } = await supabase.auth.getSession();
  const uid = session.session?.user.id;
  if (!uid) throw new Error("Zaloguj się, aby zapisać wizualizację");
  const blob = await dataUrlToBlob(input.image);
  const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${uid}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from(VISUALIZATION_BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg" });
  if (up.error) throw up.error;
  const { data, error } = await supabase
    .from("client_visualizations")
    .insert({ image_path: path, style: input.style.slice(0, 100), style_name: input.styleName.slice(0, 200), note: input.note.slice(0, 500) })
    .select("expires_at")
    .single();
  if (error) {
    await supabase.storage.from(VISUALIZATION_BUCKET).remove([path]);
    throw error;
  }
  return data.expires_at as string;
}

export async function listVisualizations(): Promise<SavedVisualization[]> {
  const { data, error } = await supabase
    .from("client_visualizations")
    .select("id,image_path,style,style_name,note,created_at,expires_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as SavedVisualization[];
  if (!rows.length) return rows;
  const signed = await supabase.storage.from(VISUALIZATION_BUCKET).createSignedUrls(rows.map((r) => r.image_path), 60 * 60);
  const urls = new Map((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({ ...r, url: urls.get(r.image_path) ?? undefined }));
}

/** Wczytuje zapisaną wizualizację jako data URL (wymagany przez dopasowanie salonów). */
export async function loadVisualization(id: string): Promise<SavedVisualization & { image: string }> {
  const { data, error } = await supabase
    .from("client_visualizations")
    .select("id,image_path,style,style_name,note,created_at,expires_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Ta wizualizacja wygasła albo nie należy do Twojego konta");
  const file = await supabase.storage.from(VISUALIZATION_BUCKET).download(data.image_path);
  if (file.error) throw file.error;
  const image = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Nie udało się odczytać wizualizacji"));
    r.readAsDataURL(file.data);
  });
  return { ...(data as SavedVisualization), image };
}

/** Opis stylizacji przekazywany do rezerwacji jako uwaga do wizyty. */
export function visualizationNote(v: Pick<SavedVisualization, "note" | "style_name">) {
  return (v.note || (v.style_name ? `Stylizacja: ${v.style_name}` : "")).slice(0, 500);
}

export const matchLink = (id: string) => `/?vis=${encodeURIComponent(id)}#salons`;
export const bookingLink = (v: Pick<SavedVisualization, "note" | "style_name">) => {
  const note = visualizationNote(v);
  return note ? `/bookings?note=${encodeURIComponent(note)}` : "/bookings";
};

export async function deleteVisualization(v: Pick<SavedVisualization, "id" | "image_path">) {
  const { error } = await supabase.from("client_visualizations").delete().eq("id", v.id);
  if (error) throw error;
  await supabase.storage.from(VISUALIZATION_BUCKET).remove([v.image_path]);
}

/** Ile pełnych dni (zaokrąglając w górę) zostało do wygaśnięcia. */
export function daysLeft(expiresAt: string, now = Date.now()) {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86400000));
}

export function expiryLabel(expiresAt: string, now = Date.now()) {
  const d = daysLeft(expiresAt, now);
  if (d <= 1) return "Wygasa w ciągu doby";
  return `Wygasa za ${d} dni`;
}
