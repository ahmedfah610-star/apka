import { sbService } from "@/lib/supabase";
import { ipZadania, wLimicie } from "@/lib/rateLimit";
import { UUID } from "@/lib/asystent/magazyn";

export const dynamic = "force-dynamic";

// Ocena odpowiedzi doradcy (👍/👎) i „wolę człowieka” — trafia do panelu (znaczniki rozmowy).
export async function POST(req: Request) {
  if (!wLimicie(`asystent-ocena:${ipZadania(req)}`, 30, 10 * 60_000)) return Response.json({ ok: false }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; ocena?: unknown; czlowiek?: unknown };
  const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
  if (!id) return Response.json({ ok: false }, { status: 400 });
  const sb = sbService();
  if (!sb) return Response.json({ ok: true });
  const { data } = await sb.from("asystent_rozmowy").select("znaczniki").eq("id", id).maybeSingle();
  if (!data) return Response.json({ ok: true });
  const zn = new Set<string>((data.znaczniki as string[] | null) ?? []);
  const zmiany: Record<string, unknown> = {};
  if (b.ocena === 1 || b.ocena === -1) {
    zmiany.ocena = b.ocena;
    if (b.ocena === -1) zn.add("zla-ocena");
    else zn.delete("zla-ocena");
  }
  if (b.czlowiek === true) zn.add("czlowiek");
  zmiany.znaczniki = [...zn];
  if (b.ocena === -1 || b.czlowiek === true) zmiany.sprawdzone = false;
  await sb.from("asystent_rozmowy").update(zmiany).eq("id", id);
  return Response.json({ ok: true });
}
