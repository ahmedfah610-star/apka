import { czyAdmin, odmowa } from "@/lib/adminAuth";
import { sbService } from "@/lib/supabase";
import { poprawUstawienia, ustawieniaDoradcy, zapiszUstawienia, UUID } from "@/lib/asystent/magazyn";
import { pasuje, podsumujRozmowe, statystyki, zakupyPoRozmowach, type Filtr, type WierszRozmowy, type ZamowienieAB } from "@/lib/asystent/panel";

export const dynamic = "force-dynamic";

const FILTRY: Filtr[] = ["sprawdz", "wszystkie", "zakup", "zle", "brak", "poza"];
const KUPIONE = ["oplacone", "wyslane", "nowe"];

// Panel „Doradca AI”: ustawienia, statystyki, lista rozmów (?dni=&filtr=) i jedna rozmowa (?id=).
export async function GET(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const u = new URL(req.url);
  const naglowki = { "Cache-Control": "no-store" };

  const id = u.searchParams.get("id");
  if (id) {
    if (!UUID.test(id)) return Response.json({ ok: false, blad: "Złe id." }, { status: 400 });
    const { data, error } = await sb.from("asystent_rozmowy").select("*").eq("id", id).maybeSingle();
    if (error || !data) return Response.json({ ok: false, blad: "Nie znaleziono rozmowy." }, { status: 404 });
    return Response.json({ ok: true, rozmowa: data }, { headers: naglowki });
  }

  const dni = Math.max(1, Math.min(30, Number(u.searchParams.get("dni")) || 7));
  const filtr = (FILTRY as string[]).includes(u.searchParams.get("filtr") ?? "") ? (u.searchParams.get("filtr") as Filtr) : "wszystkie";
  const od = new Date(Date.now() - dni * 86400000).toISOString();
  const ustawienia = await ustawieniaDoradcy(true);

  const [rozm, zam] = await Promise.all([
    sb
      .from("asystent_rozmowy")
      .select("id, utworzono, urzadzenie, grupa, wiadomosci, znaczniki, bez_wynikow, ocena, koszt_usd, sprawdzone")
      .gte("utworzono", od)
      .order("utworzono", { ascending: false })
      .limit(1000),
    sb.from("zamowienia").select("razem, klient").in("status", KUPIONE).gte("created_at", od).not("klient->doradca", "is", null).limit(2000),
  ]);
  const tabela = !rozm.error;
  const rozmowy = (rozm.data ?? []) as WierszRozmowy[];
  const zamowienia = (zam.data ?? []) as ZamowienieAB[];
  const zakupy = zakupyPoRozmowach(zamowienia);
  const lista = rozmowy.map((r) => podsumujRozmowe(r, zakupy)).filter((p) => pasuje(p, filtr)).slice(0, 1000);
  return Response.json(
    {
      ok: true,
      tabela,
      bladTabeli: rozm.error ? rozm.error.message : null,
      ustawienia,
      wylaczonyZmienna: process.env.ASYSTENT_WYLACZONY === "1",
      kluczApi: !!process.env.ANTHROPIC_API_KEY,
      statystyki: statystyki(rozmowy, zamowienia),
      lista,
    },
    { headers: naglowki },
  );
}

export async function POST(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { akcja?: unknown; id?: unknown; ustawienia?: unknown };
  if (b.akcja === "ustawienia") {
    const nowe = poprawUstawienia(b.ustawienia);
    const ok = await zapiszUstawienia(nowe);
    return ok ? Response.json({ ok: true, ustawienia: nowe }) : Response.json({ ok: false, blad: "Nie udało się zapisać." }, { status: 500 });
  }
  if (b.akcja === "sprawdzone" || b.akcja === "do-sprawdzenia") {
    const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
    if (!id) return Response.json({ ok: false, blad: "Złe id." }, { status: 400 });
    const { error } = await sb.from("asystent_rozmowy").update({ sprawdzone: b.akcja === "sprawdzone" }).eq("id", id);
    return error ? Response.json({ ok: false, blad: error.message }, { status: 500 }) : Response.json({ ok: true });
  }
  return Response.json({ ok: false, blad: "Nieznana akcja." }, { status: 400 });
}
