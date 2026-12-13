import { czyAdmin, odmowa } from "@/lib/adminAuth";
import { sbService } from "@/lib/supabase";
import { kolorDobry, pytaniaKolorow, sprawdzKolory, zmienKolor } from "@/lib/kolorZdjecia";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* eslint-disable @typescript-eslint/no-explicit-any */

// Panel → Produkty → Kolory: kolor z opisu kontra zdjęcie. Pytania tam, gdzie się nie zgadzają.
export async function GET() {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const pytania = await pytaniaKolorow(sb);
  const ids = pytania.map((p) => p.id);
  const { data } = ids.length ? await sb.from("produkty").select("id, nazwa, kolor, zdjecie, zdjecia, cena, rozmiary, ukryty, poprawki").in("id", ids) : { data: [] };
  const poId = new Map(((data ?? []) as any[]).map((p) => [String(p.id), p]));
  // Oferty Allegro produktu — link do weryfikacji koloru u źródła.
  const oferty = new Map<string, { oferta: string; rozmiar: string | null }[]>();
  if (ids.length) {
    const { data: of } = await sb.from("allegro_oferty").select("oferta_id, produkt_id, rozmiar").in("produkt_id", ids).limit(2000);
    for (const o of (of ?? []) as any[]) oferty.set(String(o.produkt_id), [...(oferty.get(String(o.produkt_id)) ?? []), { oferta: String(o.oferta_id), rozmiar: o.rozmiar ?? null }]);
  }
  const lista = pytania
    .map((q) => {
      const p = poId.get(q.id);
      if (!p || p.ukryty) return null;
      return {
        ...q,
        nazwa: String(p.poprawki?.nazwa ?? p.nazwa ?? ""),
        kolor: (p.poprawki?.kolor ?? p.kolor ?? null) as string | null,
        zdjecia: ((p.zdjecia ?? []) as string[]).filter(Boolean).slice(0, 4),
        cena: Number(p.cena) || 0,
        rozmiary: ((p.rozmiary ?? []) as unknown[]).map(String),
        oferty: oferty.get(q.id) ?? [],
      };
    })
    .filter(Boolean);
  return Response.json({ ok: true, pytania: lista }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { akcja?: string; ids?: unknown; id?: unknown; kolor?: unknown };
  const id = typeof b.id === "string" ? b.id.slice(0, 80) : "";
  const kolor = typeof b.kolor === "string" ? b.kolor.trim().slice(0, 60) : "";
  // Lista wszystkich widocznych produktów (panel sprawdza je partiami).
  if (b.akcja === "lista") {
    const ids: string[] = [];
    for (let od = 0; od < 20000; od += 1000) {
      const { data } = await sb.from("produkty").select("id").eq("ukryty", false).order("id").range(od, od + 999);
      ids.push(...((data ?? []) as { id: string }[]).map((p) => String(p.id)));
      if ((data ?? []).length < 1000) break;
    }
    return Response.json({ ok: true, ids });
  }
  if (b.akcja === "sprawdz") {
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 25) : [];
    return Response.json({ ok: true, ...(await sprawdzKolory(sb, ids)) });
  }
  if (b.akcja === "dobry") {
    await kolorDobry(sb, id, kolor || null);
    return Response.json({ ok: true });
  }
  if (b.akcja === "zmien") {
    if (!kolor) return Response.json({ ok: false, blad: "Podaj kolor." }, { status: 400 });
    const r = await zmienKolor(sb, id, kolor);
    if (r.ok) odswiezPoZmianieStanu([id]);
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  return Response.json({ ok: false, blad: "Nieznana akcja." }, { status: 400 });
}
