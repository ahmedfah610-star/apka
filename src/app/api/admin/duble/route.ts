import { czyAdmin, odmowa } from "@/lib/adminAuth";
import { sbService } from "@/lib/supabase";
import { allegroSkonfigurowany, czyPolaczony } from "@/lib/allegro";
import { cofnijScalenie, dodajGrupeDoDecyzji, ofertyNaAllegro, oznaczNieDuble, scalDuble, uporzadkujGrupe, znajdzDuble } from "@/lib/duble";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { cenaZAllegro } from "@/lib/cenaAllegro";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Panel → Duble: ta sama rzecz jako kilka produktów w sklepie. Lista grup, sprawdzenie ofert
// na Allegro, scalenie w jeden produkt albo „to nie duble”.
export async function GET() {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  try {
    const [grupy, raport] = await Promise.all([znajdzDuble(sb), sb.from("ustawienia").select("wartosc").eq("klucz", "duble_raport").maybeSingle()]);
    return Response.json({ ok: true, grupy, raport: raport.data?.wartosc ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as { akcja?: string; ids?: unknown; glowny?: unknown; inne?: unknown; tylkoUsun?: unknown; usun?: unknown; zostaw?: unknown };
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 10) : []);
  try {
    if (b.akcja === "sprawdz") {
      if (!allegroSkonfigurowany() || !(await czyPolaczony())) return Response.json({ ok: false, blad: "Sklep nie jest połączony z Allegro." }, { status: 409 });
      return Response.json({ ok: true, oferty: await ofertyNaAllegro(sb, lista(b.ids)) });
    }
    if (b.akcja === "scal") {
      const glowny = typeof b.glowny === "string" ? b.glowny.slice(0, 80) : "";
      const inne = lista(b.inne);
      // tylkoUsun: duble znikają (adres → zostający), ale ich rozmiary NIE są dokładane.
      // usun: te duble znikają bez dokładania rozmiarów; zostaw: zostają osobno (grupa nie wraca na listę).
      const usun = b.tylkoUsun === true ? inne : lista(b.usun).filter((id) => inne.includes(id));
      const zostaw = lista(b.zostaw);
      const r = await scalDuble(sb, glowny, inne, { nieaktualne: usun });
      if (r.ok && zostaw.length) await oznaczNieDuble(sb, [glowny, ...zostaw]);
      // Cena po scaleniu = cena aktywnych ofert na Allegro (gdy sklep jest połączony).
      const cena = r.ok && allegroSkonfigurowany() && (await czyPolaczony()) ? await cenaZAllegro(sb, glowny).catch(() => null) : null;
      if (r.ok) odswiezPoZmianieStanu([glowny, ...inne]);
      return Response.json({ ...r, cena }, { status: r.ok ? 200 : 400 });
    }
    // Automatycznie: nieaktualne ukryć, te same ceny scalić, różne ceny zostawić do decyzji.
    if (b.akcja === "auto") {
      if (!allegroSkonfigurowany() || !(await czyPolaczony())) return Response.json({ ok: false, blad: "Sklep nie jest połączony z Allegro." }, { status: 409 });
      const ids = lista(b.ids);
      const r = await uporzadkujGrupe(sb, ids); // ze stanem i ceną z Allegro
      if (r.ok && r.plan?.glowny) odswiezPoZmianieStanu(ids);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.akcja === "cofnij") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const c = (b as any).cofnij;
      const r = await cofnijScalenie(sb, c);
      if (r.ok) odswiezPoZmianieStanu([c.glowny, c.dubel]);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.akcja === "do-decyzji") {
      await dodajGrupeDoDecyzji(sb, lista(b.ids));
      return Response.json({ ok: true });
    }
    if (b.akcja === "nie-duble") {
      await oznaczNieDuble(sb, lista(b.ids));
      return Response.json({ ok: true });
    }
    return Response.json({ ok: false, blad: "Nieznana akcja." }, { status: 400 });
  } catch (e) {
    return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd" }, { status: 500 });
  }
}
