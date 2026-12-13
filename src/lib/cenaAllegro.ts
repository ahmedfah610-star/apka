import { ofertyNaAllegro } from "@/lib/duble";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Cena produktu zgodna z Allegro: cena AKTYWNYCH ofert powiązanych z produktem. Gdy oferty mają
// różne ceny (np. inna cena za większe rozmiary) — ta, którą ma najwięcej ofert, a przy remisie
// wyższa (sklep nie sprzedaje taniej niż Allegro). Produkt z obniżką „-X%” w panelu pomijamy —
// tam cena sklepu jest celowo niższa.

/** Cena dla produktu z cen ofert (czysta funkcja — testowalna). */
export function wybierzCene(ceny: number[]): number | null {
  const dobre = ceny.filter((c) => Number.isFinite(c) && c > 0).map((c) => Math.round(c * 100) / 100);
  if (!dobre.length) return null;
  const ile = new Map<number, number>();
  for (const c of dobre) ile.set(c, (ile.get(c) ?? 0) + 1);
  return [...ile.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

export type WynikCeny = { ok: boolean; blad?: string; cena?: number; bylo?: number; zmieniono?: boolean; ceny?: { rozmiar: string | null; cena: number }[]; uwaga?: string };

export async function cenaZAllegro(sb: any, produktId: string): Promise<WynikCeny> {
  const { data: p } = await sb.from("produkty").select("id, cena, badge").eq("id", produktId).maybeSingle();
  if (!p) return { ok: false, blad: "Nie ma takiego produktu." };
  if (/\d+\s*%/.test(String(p.badge ?? ""))) return { ok: true, zmieniono: false, bylo: Number(p.cena), uwaga: `produkt ma obniżkę „${p.badge}” — cena bez zmian` };
  const oferty = (await ofertyNaAllegro(sb, [produktId]))[produktId] ?? [];
  const aktywne = oferty.filter((o) => o.status === "ACTIVE" && o.cena != null).map((o) => ({ rozmiar: o.rozmiar, cena: Number(o.cena) }));
  if (!aktywne.length) return { ok: false, blad: oferty.length ? "Żadna z ofert tego produktu nie jest aktywna na Allegro." : "Produkt nie jest powiązany z ofertą Allegro." };
  const cena = wybierzCene(aktywne.map((o) => o.cena))!;
  const bylo = Number(p.cena);
  const rozne = new Set(aktywne.map((o) => o.cena)).size > 1;
  const uwaga = rozne ? `oferty na Allegro mają różne ceny (${[...new Set(aktywne.map((o) => o.cena))].join(" / ")} zł) — ustawiono ${cena} zł` : undefined;
  if (Math.abs(bylo - cena) < 0.005) return { ok: true, cena, bylo, zmieniono: false, ceny: aktywne, uwaga };
  const { error } = await sb.from("produkty").update({ cena }).eq("id", produktId);
  if (error) return { ok: false, blad: error.message };
  return { ok: true, cena, bylo, zmieniono: true, ceny: aktywne, uwaga };
}
