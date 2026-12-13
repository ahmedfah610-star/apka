import { czyAdmin, odmowa } from "@/lib/adminAuth";
import { sbService } from "@/lib/supabase";
import { odlaczKolor, odrzucPropozycje, polaczKolory, stanKolorow } from "@/lib/kolory";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Panel → Produkty → Kolory: ręczne łączenie kolorów tego samego wzoru w rodzinę (każdy kolor
// zostaje osobnym produktem). Propozycje, rodziny, połącz / odłącz / „to różne wzory”.
export async function GET() {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  try {
    return Response.json({ ok: true, ...(await stanKolorow(sb)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { akcja?: string; ids?: unknown; id?: unknown };
  const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 20) : [];
  const id = typeof b.id === "string" ? b.id.slice(0, 80) : "";
  if (b.akcja === "polacz") {
    const r = await polaczKolory(sb, ids);
    if (r.ok) odswiezPoZmianieStanu(ids);
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  if (b.akcja === "odlacz") {
    const r = await odlaczKolor(sb, id);
    if (r.ok) odswiezPoZmianieStanu([id]);
    return Response.json(r, { status: r.ok ? 200 : 400 });
  }
  if (b.akcja === "odrzuc") {
    await odrzucPropozycje(sb, ids);
    return Response.json({ ok: true });
  }
  return Response.json({ ok: false, blad: "Nieznana akcja." }, { status: 400 });
}
