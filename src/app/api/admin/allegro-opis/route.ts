import { czyAdmin } from "@/lib/adminAuth";
import { allegroSkonfigurowany, czyPolaczony } from "@/lib/allegro";
import { pobierzOpisZAllegro } from "@/lib/allegroOpis";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { sbService, supabaseWlaczony } from "@/lib/supabase";
import { slugProduktu } from "@/lib/adresProduktu";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Panel → Edytuj produkt → „Pobierz opis z Allegro”: tylko opis (główny i rozmiarów),
// bez zdjęć, stanów i cen.
export async function POST(req: Request) {
  if (!czyAdmin()) return Response.json({ ok: false, blad: "Sesja panelu wygasła — wejdź w Panel i zaloguj się ponownie." }, { status: 401 });
  if (!supabaseWlaczony()) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 501 });
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 501 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || typeof id !== "string" || id.length > 80) return Response.json({ ok: false, blad: "Brak produktu." }, { status: 400 });
  if (!allegroSkonfigurowany() || !(await czyPolaczony())) {
    return Response.json({ ok: false, blad: "Sklep nie jest teraz połączony z Allegro — połącz ponownie w panelu (Allegro)." }, { status: 409 });
  }
  const wynik = await pobierzOpisZAllegro(sb, id);
  if (!wynik.ok) return Response.json(wynik, { status: 400 });
  const { data: p } = await sb.from("produkty").select("id, nazwa, kolor").eq("id", id).maybeSingle();
  odswiezPoZmianieStanu([id, ...(p ? [slugProduktu(p as { id: string; nazwa: string; kolor?: string | null })] : [])]);
  return Response.json(wynik);
}
