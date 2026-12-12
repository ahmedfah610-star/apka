import { urlProduktu } from "@/lib/adresProduktu";
import { BAZA_URL } from "@/lib/seo";
import { porownajRozmiary } from "@/lib/rozmiary";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Linki do produktów (np. po rozdzieleniu) — nazwa i kolor jak w sklepie (z poprawkami z panelu).
export type LinkProduktu = { id: string; nazwa: string; kolor: string | null; rozmiary: string[]; stan: number; url: string; ukryty: boolean };

export async function linkiProduktow(sb: any, ids: string[]): Promise<LinkProduktu[]> {
  const lista = [...new Set(ids.filter(Boolean))];
  if (!lista.length) return [];
  const wiersze: any[] = [];
  for (let i = 0; i < lista.length; i += 200) {
    const { data } = await sb.from("produkty").select("id, nazwa, kolor, rozmiary, stan, ukryty, poprawki").in("id", lista.slice(i, i + 200));
    wiersze.push(...(data ?? []));
  }
  const poId = new Map(wiersze.map((w) => [String(w.id), w]));
  return lista
    .map((id) => poId.get(id))
    .filter(Boolean)
    .map((w) => {
      const nazwa = String(w.poprawki?.nazwa ?? w.nazwa ?? "");
      const kolor = (w.poprawki?.kolor ?? w.kolor ?? null) as string | null;
      return {
        id: String(w.id),
        nazwa,
        kolor,
        rozmiary: ((w.rozmiary ?? []) as unknown[]).map(String).sort(porownajRozmiary),
        stan: Number(w.stan) || 0,
        url: BAZA_URL + urlProduktu({ id: String(w.id), nazwa, kolor }),
        ukryty: !!w.ukryty,
      };
    });
}
