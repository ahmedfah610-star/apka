import { ofertyNaAllegro, type OfertaNaAllegro } from "@/lib/duble";
import { powiazZAllegro } from "@/lib/powiazanieOfert";
import { porownajRozmiary } from "@/lib/rozmiary";

/* eslint-disable @typescript-eslint/no-explicit-any */

// „Stan z Allegro” (edytor produktu): ilości prosto z ofert Allegro, od razu — bez czekania na
// synchronizację o 21:00. Oferta aktywna → jej ilość, zakończona/nieaktywna → 0. Produkt bez
// powiązanych ofert najpierw próbujemy powiązać (nazwa + zdjęcie). Rozmiary bez oferty zostają.

/** Nowe stany rozmiarów z ofert (czysta funkcja — testowalna). Kilka ofert na rozmiar → większa ilość. */
export function stanyZOfert(obecne: Record<string, number> | null, oferty: OfertaNaAllegro[]): { sr: Record<string, number>; sprawdzone: string[]; bezOferty: string[] } {
  const sr: Record<string, number> = { ...(obecne ?? {}) };
  // Rozmiar bez żadnej oferty na Allegro (stary stan z dawnego importu) → 0, żeby sklep nie sprzedawał tego, czego nie ma.
  // Gdy któraś oferta nie dała się odczytać (błąd), rozmiarów bez oferty nie ruszamy.
  const zBledem = oferty.some((o) => o.blad);
  const zOfert = new Set(oferty.map((o) => o.rozmiar).filter(Boolean));
  const bezOferty = zBledem ? [] : Object.keys(sr).filter((r) => !zOfert.has(r) && (Number(sr[r]) || 0) > 0);
  for (const r of bezOferty) sr[r] = 0;
  const z: Record<string, number> = {};
  for (const o of oferty) {
    if (o.blad || !o.rozmiar) continue;
    const ile = o.status === "ACTIVE" ? Math.max(0, Math.floor(Number(o.sztuk) || 0)) : 0;
    z[o.rozmiar] = Math.max(z[o.rozmiar] ?? 0, ile);
  }
  for (const [r, ile] of Object.entries(z)) sr[r] = ile;
  return { sr, sprawdzone: Object.keys(z).sort(porownajRozmiary), bezOferty };
}

export type WynikStanu = { ok: boolean; blad?: string; przed?: Record<string, number>; po?: Record<string, number>; oferty?: OfertaNaAllegro[]; powiazano?: number; bezOferty?: string[] };

export async function stanZAllegro(sb: any, produktId: string): Promise<WynikStanu> {
  const { data: p } = await sb.from("produkty").select("id, rozmiary, stan, stan_rozmiary").eq("id", produktId).maybeSingle();
  if (!p) return { ok: false, blad: "Nie ma takiego produktu." };
  let oferty = (await ofertyNaAllegro(sb, [produktId]))[produktId] ?? [];
  let powiazano = 0;
  if (!oferty.length) {
    const r = await powiazZAllegro(sb, produktId);
    powiazano = r.powiazane.length;
    if (powiazano) oferty = (await ofertyNaAllegro(sb, [produktId]))[produktId] ?? [];
  }
  if (!oferty.length)
    return { ok: false, blad: "Na Allegro nie ma aktywnej oferty tego produktu (ani powiązanej) — stan w sklepie jest nieaktualny. Rozważ „Ukryj w sklepie”." };
  const przed = (p.stan_rozmiary ?? {}) as Record<string, number>;
  const { sr, sprawdzone, bezOferty } = stanyZOfert(przed, oferty);
  if (!sprawdzone.length) return { ok: false, blad: "Nie udało się odczytać ofert z Allegro — spróbuj za chwilę.", oferty };
  // Nowy rozmiar tylko, gdy jest na stanie (zakończona oferta nie dokłada „brak” do listy).
  const rozmiary = [...new Set([...((p.rozmiary ?? []) as string[]).map(String), ...sprawdzone.filter((r) => (sr[r] ?? 0) > 0)])].sort(porownajRozmiary);
  const { error } = await sb
    .from("produkty")
    .update({ stan_rozmiary: sr, stan: rozmiary.reduce((s, r) => s + (Number(sr[r]) || 0), 0), rozmiary })
    .eq("id", produktId);
  if (error) return { ok: false, blad: error.message };
  return { ok: true, przed, po: sr, oferty, powiazano, bezOferty };
}
