import { nazwaBezRozmiarow } from "@/lib/allegroImport";
import { ladnaNazwa } from "@/lib/nazwa";
import { odcisk, roznica } from "@/lib/odciskZdjecia";
import { plikZdjecia } from "@/lib/watpliwe";
import { PROG_DUBLA } from "@/lib/duble";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Ochrona przed dublami przy dopasowaniu nowej oferty z Allegro: ten sam kolor i to samo zdjęcie
// główne co produkt w sklepie = ta sama rzecz — nawet gdy tytuł różni się kropką („moro.” / „moro”)
// albo cena jest inna. Wtedy oferta trafia do tego produktu zamiast tworzyć nowy (dubel).

const normKolor = (k: unknown) => String(k ?? "").toLowerCase().replace(/\s+/g, " ").trim();
/** Nazwa bez rozmiarów, wielkości liter i znaków przestankowych. */
export const luznaNazwa = (n: unknown) =>
  ladnaNazwa(nazwaBezRozmiarow(String(n ?? "")))
    .toLowerCase()
    .replace(/[^a-z0-9ąćęłńóśźż]+/g, " ")
    .trim();

export type ProduktIndeksu = { id: string; nazwa: string; kolor: string | null; zdjecia?: string[] | null; zdjecie?: string | null };

export type IndeksZdjec = { poPliku: Map<string, string[]>; poNazwie: Map<string, ProduktIndeksu[]> };

const glowne = (p: { zdjecia?: string[] | null; zdjecie?: string | null }) => (p.zdjecia ?? []).find(Boolean) ?? p.zdjecie ?? null;

/** Indeks widocznych produktów: kolor|plik zdjęcia głównego oraz kolor|luźna nazwa. */
export function indeksZdjec(produkty: ProduktIndeksu[]): IndeksZdjec {
  const poPliku = new Map<string, string[]>();
  const poNazwie = new Map<string, ProduktIndeksu[]>();
  for (const p of produkty) {
    const z = glowne(p);
    if (!z) continue;
    const kp = `${normKolor(p.kolor)}|${plikZdjecia(z)}`;
    if (!(poPliku.get(kp) ?? []).includes(p.id)) poPliku.set(kp, [...(poPliku.get(kp) ?? []), p.id]);
    const kn = `${normKolor(p.kolor)}|${luznaNazwa(p.nazwa)}`;
    if (!(poNazwie.get(kn) ?? []).some((x) => x.id === p.id)) poNazwie.set(kn, [...(poNazwie.get(kn) ?? []), p]);
  }
  return { poPliku, poNazwie };
}

/** Produkt sklepu, który jest tą samą rzeczą co oferta (ten sam kolor + to samo zdjęcie główne), albo null. */
export async function tenSamProdukt(oferta: { nazwa?: unknown; kolor?: unknown; zdjecia?: string[] | null; zdjecie?: string | null }, indeks: IndeksZdjec): Promise<string | null> {
  const z = glowne(oferta);
  if (!z) return null;
  const kol = normKolor(oferta.kolor);
  const zPliku = indeks.poPliku.get(`${kol}|${plikZdjecia(z)}`) ?? [];
  if (zPliku.length) return zPliku[0];
  // To samo zdjęcie wgrane ponownie (inny plik): tylko wśród produktów o tej samej nazwie i kolorze.
  const kandydaci = indeks.poNazwie.get(`${kol}|${luznaNazwa(oferta.nazwa)}`) ?? [];
  if (!kandydaci.length) return null;
  const o = await odcisk(z);
  if (!o) return null;
  const pasujace: string[] = [];
  for (const k of kandydaci.slice(0, 8)) {
    const kz = glowne(k);
    const ok = kz ? await odcisk(kz) : null;
    if (ok && roznica(o, ok) <= PROG_DUBLA) pasujace.push(k.id);
  }
  return pasujace[0] ?? null;
}
