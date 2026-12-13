import { czyAdmin } from "@/lib/adminAuth";
import { allegroSkonfigurowany, czyPolaczony } from "@/lib/allegro";
import { kopiaOpisu, pobierzOpisZAllegro, przywrocOpis } from "@/lib/allegroOpis";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { sbService, supabaseWlaczony } from "@/lib/supabase";
import { slugProduktu } from "@/lib/adresProduktu";
import { cenaZAllegro } from "@/lib/cenaAllegro";
import { stanZAllegro } from "@/lib/stanAllegro";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Panel → Edytuj produkt → „Pobierz opis z Allegro”: tylko opis (główny i rozmiarów),
// bez zdjęć, stanów i cen.
export async function POST(req: Request) {
  if (!czyAdmin()) return Response.json({ ok: false, blad: "Sesja panelu wygasła — wejdź w Panel i zaloguj się ponownie." }, { status: 401 });
  if (!supabaseWlaczony()) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 501 });
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 501 });
  const { id, akcja } = (await req.json().catch(() => ({}))) as { id?: string; akcja?: string };
  if (!id || typeof id !== "string" || id.length > 80) return Response.json({ ok: false, blad: "Brak produktu." }, { status: 400 });
  const odswiez = async () => {
    const { data: p } = await sb.from("produkty").select("id, nazwa, kolor").eq("id", id).maybeSingle();
    odswiezPoZmianieStanu([id, ...(p ? [slugProduktu(p as { id: string; nazwa: string; kolor?: string | null })] : [])]);
  };
  // Kopia opisu sprzed ostatniego pobrania z Allegro: czy jest / przywróć.
  if (akcja === "kopia") return Response.json({ ok: true, kopia: await kopiaOpisu(sb, id) });
  if (akcja === "przywroc") {
    const r = await przywrocOpis(sb, id);
    if (r.ok) await odswiez();
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  if (!allegroSkonfigurowany() || !(await czyPolaczony())) {
    return Response.json({ ok: false, blad: "Sklep nie jest teraz połączony z Allegro — połącz ponownie w panelu (Allegro)." }, { status: 409 });
  }
  // „Stan z Allegro”: ilości z ofert od razu (bez czekania na synchronizację).
  if (akcja === "stan") {
    const r = await stanZAllegro(sb, id);
    if (r.ok) await odswiez();
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  // „Cena z Allegro”: cena aktywnych ofert produktu.
  if (akcja === "cena") {
    const r = await cenaZAllegro(sb, id);
    if (r.ok && r.zmieniono) await odswiez();
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  const wynik = await pobierzOpisZAllegro(sb, id);
  if (!wynik.ok) return Response.json(wynik, { status: 400 });
  await odswiez();
  return Response.json(wynik);
}
