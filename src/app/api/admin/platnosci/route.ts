import { czyAdmin } from "@/lib/adminAuth";
import { metodyPlatnosci } from "@/lib/przelewy24";

export const dynamic = "force-dynamic";

// Panel: jakie metody płatności są aktywne na koncie Przelewy24 (tylko odczyt, bez transakcji).
export async function GET(req: Request) {
  if (!czyAdmin()) return Response.json({ ok: false }, { status: 401 });
  const kwota = Math.max(100, Math.min(1_000_000, Number(new URL(req.url).searchParams.get("kwota")) || 5000));
  return Response.json(await metodyPlatnosci(kwota));
}
