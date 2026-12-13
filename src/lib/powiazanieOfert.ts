import { mapujOferte, nazwaBezRozmiarow, szczegoly } from "@/lib/allegroImport";
import { wszystkieAktywne } from "@/lib/allegroStany";
import { ladnaNazwa } from "@/lib/nazwa";
import { wspolneZdjecie } from "@/lib/odciskZdjecia";
import { plikZdjecia } from "@/lib/watpliwe";

/* eslint-disable @typescript-eslint/no-explicit-any */

// „Znajdź oferty na Allegro” dla produktu bez powiązanych ofert (stary import, niejednoznaczne
// dopasowanie). Szukamy wśród AKTYWNYCH ofert tej samej nazwy i potwierdzamy zdjęciem (zdjęcie
// główne oferty = któreś zdjęcie produktu). Oferty bez produktu powiązujemy; oferty innego
// produktu tylko zgłaszamy (to zwykle dubel — Panel → Duble).

const norm = (n: string) => ladnaNazwa(nazwaBezRozmiarow(n || "")).toLowerCase().replace(/\s+/g, " ").trim();

export type WynikPowiazania = {
  ok: boolean;
  blad?: string;
  powiazane: { oferta: string; rozmiar: string | null }[];
  uInnych: { oferta: string; rozmiar: string | null; produkt: string }[];
  kandydatow: number;
};

/** Czy nazwa oferty to nazwa produktu (bez rozmiarów, wielkości liter i ozdobników). */
export const taSamaNazwa = (oferta: string, produkt: string) => !!norm(oferta) && norm(oferta) === norm(produkt);

export async function powiazZAllegro(sb: any, produktId: string, aktywneGotowe?: any[]): Promise<WynikPowiazania> {
  const pusty = { powiazane: [], uInnych: [], kandydatow: 0 };
  const { data: p } = await sb.from("produkty").select("id, nazwa, zdjecie, zdjecia").eq("id", produktId).maybeSingle();
  if (!p) return { ok: false, blad: "Nie ma takiego produktu.", ...pusty };
  const zdjeciaProduktu: string[] = ((p.zdjecia ?? []) as string[]).filter(Boolean);
  if (!zdjeciaProduktu.length && p.zdjecie) zdjeciaProduktu.push(p.zdjecie);
  if (!zdjeciaProduktu.length) return { ok: false, blad: "Produkt nie ma zdjęć — nie da się porównać z Allegro.", ...pusty };

  let aktywne: any[];
  try {
    aktywne = aktywneGotowe ?? (await wszystkieAktywne());
  } catch (e) {
    return { ok: false, blad: e instanceof Error ? e.message.slice(0, 200) : "Nie udało się pobrać ofert z Allegro.", ...pusty };
  }
  const kandydaci = aktywne.filter((o) => taSamaNazwa(String(o.name ?? ""), String(p.nazwa ?? ""))).slice(0, 40);
  if (!kandydaci.length) return { ok: true, ...pusty };

  const { data: mapy } = await sb.from("allegro_oferty").select("oferta_id, produkt_id").in("oferta_id", kandydaci.map((o) => String(o.id)));
  const mapa = new Map<string, string | null>(((mapy ?? []) as { oferta_id: string; produkt_id: string | null }[]).map((m) => [String(m.oferta_id), m.produkt_id]));
  const idInnych = [...new Set([...mapa.values()].filter((x): x is string => !!x && x !== produktId))];
  const { data: inne } = idInnych.length ? await sb.from("produkty").select("id, ukryty").in("id", idInnych) : { data: [] };
  const widoczneInne = new Set(((inne ?? []) as { id: string; ukryty: boolean }[]).filter((x) => !x.ukryty).map((x) => String(x.id)));
  const plikiProduktu = new Set(zdjeciaProduktu.map(plikZdjecia));

  const wynik: WynikPowiazania = { ok: true, powiazane: [], uInnych: [], kandydatow: kandydaci.length };
  for (const o of kandydaci) {
    const id = String(o.id);
    const juz = mapa.get(id);
    if (juz === produktId) continue;
    const glowne = String(o.primaryImage?.url ?? "");
    const pasuje = glowne && (plikiProduktu.has(plikZdjecia(glowne)) || (await wspolneZdjecie([glowne], zdjeciaProduktu)));
    if (!pasuje) continue;
    let rozmiar: string | null = null;
    try {
      const det = await szczegoly(id);
      rozmiar = mapujOferte({ ...det, id: det?.id ?? id, name: det?.name ?? o.name }).rozmiar ?? null;
    } catch {
      continue; // nie da się ustalić rozmiaru — pomijamy, nic nie psujemy
    }
    if (juz && widoczneInne.has(juz)) {
      wynik.uInnych.push({ oferta: id, rozmiar, produkt: juz });
      continue;
    }
    const { error } = await sb
      .from("allegro_oferty")
      .upsert({ oferta_id: id, produkt_id: produktId, rozmiar, nazwa: String(o.name ?? "").slice(0, 200), sprawdzono: new Date().toISOString() }, { onConflict: "oferta_id" });
    if (error) return { ...wynik, ok: false, blad: error.message };
    wynik.powiazane.push({ oferta: id, rozmiar });
  }
  return wynik;
}

/** Widoczne produkty z Allegro ze stanem > 0, które nie mają żadnej powiązanej oferty (stan nie jest synchronizowany). */
export async function produktyBezOfert(sb: any): Promise<{ id: string; nazwa: string; kolor: string | null; stan: number; rozmiary: string[] }[]> {
  const produkty: any[] = [];
  for (let od = 0; od < 20000; od += 1000) {
    const { data } = await sb.from("produkty").select("id, nazwa, kolor, stan, rozmiary").like("id", "al-%").eq("ukryty", false).gt("stan", 0).order("id").range(od, od + 999);
    produkty.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const z = new Set<string>();
  for (let od = 0; od < 50000; od += 1000) {
    const { data } = await sb.from("allegro_oferty").select("produkt_id").not("produkt_id", "is", null).order("oferta_id").range(od, od + 999);
    for (const r of data ?? []) z.add(String(r.produkt_id));
    if ((data ?? []).length < 1000) break;
  }
  return produkty.filter((p) => !z.has(String(p.id))).map((p) => ({ id: String(p.id), nazwa: String(p.nazwa), kolor: p.kolor ?? null, stan: Number(p.stan) || 0, rozmiary: (p.rozmiary ?? []).map(String) }));
}

/** Powiązanie wielu produktów naraz (jedna lista aktywnych ofert z Allegro na całą partię). */
export async function powiazWiele(sb: any, ids: string[]): Promise<Record<string, WynikPowiazania>> {
  const aktywne = await wszystkieAktywne();
  const wynik: Record<string, WynikPowiazania> = {};
  for (const id of ids.slice(0, 25)) wynik[id] = await powiazZAllegro(sb, id, aktywne);
  return wynik;
}
