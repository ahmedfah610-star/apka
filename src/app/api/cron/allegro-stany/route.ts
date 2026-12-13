import { synchronizujStany } from "@/lib/allegroStany";
import { zrodloAllegro } from "@/lib/allegro";
import { automatycznePrzypomnienia } from "@/lib/przypomnieniaPlatnosci";
import { sbService } from "@/lib/supabase";
import { uporzadkujDubleWCzasie } from "@/lib/duble";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Codzienna synchronizacja ilości z Allegro (Vercel Cron, chroniony CRON_SECRET).
// Wynik zapisywany w ustawienia/allegro_stany — widoczny w panelu „Import z Allegro".
export async function GET(req: Request) {
  const sekret = process.env.CRON_SECRET;
  if (!sekret) return Response.json({ ok: false, powod: "brak_CRON_SECRET" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${sekret}`) {
    return Response.json({ ok: false, powod: "brak_dostepu" }, { status: 401 });
  }
  zrodloAllegro("cron stany 21:00");
  const start = Date.now();
  const r = await synchronizujStany({ zrodlo: "codzienna" });
  // Przy okazji (wieczorem): przypomnienia o niedokończonej płatności — rano idą z crona „opinie".
  const sb = sbService();
  const przypomnienia = sb ? await automatycznePrzypomnienia(sb) : { ok: false };
  // W tym samym uruchomieniu (bez osobnego zadania): porządkowanie dubli, ile zmieści się w czasie.
  const duble = sb && r.ok ? await uporzadkujDubleWCzasie(sb, start + 50000).catch(() => null) : null;
  return Response.json({ ...r, przypomnienia, duble }, { status: r.ok ? 200 : 500 });
}
