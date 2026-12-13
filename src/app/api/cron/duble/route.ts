import { zrodloAllegro, allegroSkonfigurowany, czyPolaczony } from "@/lib/allegro";
import { uporzadkujGrupe, znajdzDuble } from "@/lib/duble";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { sbService } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Codziennie po synchronizacji stanów: duble w sklepie porządkują się same (Vercel Cron, CRON_SECRET).
// Produkt bez aktywnej oferty — ukryty; aktywne — scalone w jeden; stany i cena z aktualnych ofert Allegro.
// Tyle grup, ile zmieści się w czasie funkcji — reszta następnej nocy. Raport: ustawienia/duble_raport.
const BUDZET_MS = 45000;

export async function GET(req: Request) {
  const sekret = process.env.CRON_SECRET;
  if (!sekret) return Response.json({ ok: false, powod: "brak_CRON_SECRET" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${sekret}`) return Response.json({ ok: false, powod: "brak_dostepu", wersja: 3 }, { status: 401 });
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, powod: "brak_bazy" }, { status: 503 });
  if (!allegroSkonfigurowany() || !(await czyPolaczony())) return Response.json({ ok: false, powod: "allegro_niepolaczone" });
  zrodloAllegro("cron duble");

  const start = Date.now();
  const grupy = await znajdzDuble(sb);
  const raport = { czas: new Date().toISOString(), grup: grupy.length, uporzadkowane: 0, ukryte: 0, scalone: 0, pominiete: 0, bledy: 0 };
  const zmienione: string[] = [];
  for (const g of grupy) {
    if (Date.now() - start > BUDZET_MS) break;
    const ids = g.map((p) => p.id);
    const r = await uporzadkujGrupe(sb, ids).catch(() => null);
    if (!r?.ok) {
      raport.bledy++;
      continue;
    }
    if (!r.plan?.glowny || !(r.plan.scal.length + r.plan.nieaktualne.length)) {
      raport.pominiete++;
      continue;
    }
    raport.uporzadkowane++;
    raport.ukryte += r.plan.nieaktualne.length;
    raport.scalone += r.plan.scal.length;
    zmienione.push(...ids);
  }
  if (zmienione.length) odswiezPoZmianieStanu(zmienione);
  await sb.from("ustawienia").upsert({ klucz: "duble_raport", wartosc: raport, zaktualizowano: new Date().toISOString() });
  return Response.json({ ok: true, ...raport });
}
