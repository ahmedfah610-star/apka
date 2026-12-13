import { hash36, kategoriaIWiek, mapujOferte, nazwaBezRozmiarow, szczegoly, WIEK_LABEL } from "@/lib/allegroImport";
import { ladnaNazwa } from "@/lib/nazwa";
import { porownajRozmiary } from "@/lib/rozmiary";
import { wspolneZdjecie } from "@/lib/odciskZdjecia";
import { plikZdjecia, zdjeciaZOpisu } from "@/lib/watpliwe";
import { dodajRozdzielone } from "@/lib/rozdzieloneProdukty";
import { pobierzOpisZAllegro } from "@/lib/allegroOpis";
import { opisBledu } from "@/lib/bledyAllegro";
import { linkiProduktow, type LinkProduktu } from "@/lib/linkiProduktow";
import type { Kategoria } from "@/data/produkty";

/* eslint-disable @typescript-eslint/no-explicit-any */

// „Rozdziel według Allegro”: dla pomieszanego produktu pobieramy KAŻDĄ powiązaną ofertę z Allegro
// (kolor, zdjęcia, opis, ilość) i grupujemy oferty, które są tą samą rzeczą: ten sam kolor w ofercie
// i wspólne zdjęcie (ten sam plik albo to samo zdjęcie wgrane ponownie). Każda grupa = osobny produkt
// z własnymi zdjęciami, kolorem, rozmiarami i świeżym opisem z Allegro. Najpierw podgląd w panelu,
// potem zatwierdzenie — decyzja jest trwała (synchronizacja i import jej nie cofną).

export type OfertaPodzialu = {
  oferta: string;
  rozmiar: string | null;
  kolor: string | null;
  nazwa: string;
  cena: number;
  sztuk: number;
  zdjecia: string[]; // galeria oferty
  opisZdjecia: string[];
  opisHtml: string | null;
  opis: string | null;
};
export type GrupaPodzialu = { kolor: string | null; rozmiary: string[]; oferty: string[]; zdjecia: string[] };
export type Propozycja =
  | { ok: true; produkt: string; nazwa: string; glowna: number; grupy: GrupaPodzialu[]; oferty: OfertaPodzialu[]; bezOferty: string[]; pominiete: Pominieta[] }
  | { ok: false; blad: string; bezOfert?: boolean };

const normKolor = (k: string | null) => (k ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export type Pominieta = { oferta: string; rozmiar: string | null; blad: string };

/** Oferty produktu prosto z Allegro. Oferta, której Allegro nie oddaje (np. usunięta), jest pomijana
 *  i zgłaszana — jej rozmiar zostaje przy głównym produkcie; błąd całości tylko gdy nie ma żadnej. */
export async function ofertyProduktu(sb: any, produktId: string, pominiete: Pominieta[] = []): Promise<OfertaPodzialu[]> {
  const { data, error } = await sb.from("allegro_oferty").select("oferta_id, rozmiar").eq("produkt_id", produktId).limit(50);
  if (error) throw new Error(error.message);
  const wynik: OfertaPodzialu[] = [];
  for (const o of (data ?? []) as { oferta_id: string; rozmiar: string | null }[]) {
    let det: any;
    try {
      det = await szczegoly(o.oferta_id);
    } catch (e) {
      pominiete.push({ oferta: o.oferta_id, rozmiar: o.rozmiar, blad: e instanceof Error ? opisBledu(e.message) : "błąd" });
      continue;
    }
    const m = mapujOferte({ ...det, id: det?.id ?? o.oferta_id });
    const w = m.wiersz as any;
    wynik.push({
      oferta: o.oferta_id,
      rozmiar: m.rozmiar ?? o.rozmiar ?? null,
      kolor: (w.kolor as string | null) ?? null,
      nazwa: String(det?.name ?? w.nazwa ?? ""),
      cena: Number(w.cena) || 0,
      sztuk: m.sztuk,
      zdjecia: (w.zdjecia as string[]) ?? [],
      opisZdjecia: zdjeciaZOpisu(w.opis_html),
      opisHtml: (w.opis_html as string | null) ?? null,
      opis: (w.opis as string | null) ?? null,
    });
  }
  return wynik;
}

/** Główne zdjęcie oferty: pierwsze w opisie (tam sprzedawca pokazuje TĘ rzecz), a bez zdjęć w opisie — pierwsze z galerii.
 *  Dalsze zdjęcia bywają wspólne dla różnych rzeczy (kolaż „wszystkie kolory”, zdjęcia dorzucone na końcu opisu). */
export const glowneZdjecie = (o: Pick<OfertaPodzialu, "zdjecia" | "opisZdjecia">): string | null => o.opisZdjecia[0] ?? o.zdjecia[0] ?? null;

/** Ta sama rzecz: ten sam kolor w ofercie i to samo główne zdjęcie (ten sam plik albo ten sam obraz wgrany ponownie). */
async function taSamaRzecz(a: OfertaPodzialu, b: OfertaPodzialu): Promise<boolean> {
  if (normKolor(a.kolor) !== normKolor(b.kolor)) return false;
  const ga = glowneZdjecie(a);
  const gb = glowneZdjecie(b);
  if (!ga || !gb) return false;
  if (plikZdjecia(ga) === plikZdjecia(gb)) return true;
  return wspolneZdjecie([ga], [gb]);
}

/** Grupy ofert (czysta logika na danych — testowalna). */
/** `osobno`: każda oferta Allegro = osobny produkt (bez łączenia po zdjęciach). */
export async function grupujOferty(
  oferty: OfertaPodzialu[],
  zdjecieProduktu: string | null,
  osobno = false,
): Promise<{ grupy: GrupaPodzialu[]; glowna: number }> {
  const rodzic = oferty.map((_, i) => i);
  const korzen = (i: number): number => (rodzic[i] === i ? i : (rodzic[i] = korzen(rodzic[i])));
  if (!osobno)
    for (let i = 0; i < oferty.length; i++)
      for (let j = i + 1; j < oferty.length; j++) if (korzen(i) !== korzen(j) && (await taSamaRzecz(oferty[i], oferty[j]))) rodzic[korzen(j)] = korzen(i);
  const mapa = new Map<number, OfertaPodzialu[]>();
  oferty.forEach((o, i) => mapa.set(korzen(i), [...(mapa.get(korzen(i)) ?? []), o]));
  const listy = [...mapa.values()];
  // Ile grup ma dane zdjęcie w galerii — zdjęcie wspólne dla kilku rzeczy (kolaż, skopiowana galeria)
  // nie trafia do żadnej z nich, chyba że grupa nie miałaby wtedy żadnego zdjęcia.
  const wGrupach = new Map<string, number>();
  for (const g of listy) for (const f of new Set(g.flatMap((o) => o.zdjecia).map(plikZdjecia))) wGrupach.set(f, (wGrupach.get(f) ?? 0) + 1);
  const grupy: GrupaPodzialu[] = listy.map((g) => {
    const zdj: string[] = [];
    const pliki = new Set<string>();
    const wlasne = g.flatMap((o) => o.zdjecia).filter((z) => listy.length < 2 || (wGrupach.get(plikZdjecia(z)) ?? 0) < 2);
    // Główne zdjęcia ofert na początek galerii (to one pokazują tę rzecz).
    const kolejnosc = [...g.map(glowneZdjecie).filter((z): z is string => !!z), ...(wlasne.length ? wlasne : g.flatMap((o) => o.zdjecia))];
    for (const z of kolejnosc)
      if (!pliki.has(plikZdjecia(z))) {
        pliki.add(plikZdjecia(z));
        zdj.push(z);
      }
    return {
      kolor: g[0].kolor,
      rozmiary: [...new Set(g.map((o) => o.rozmiar).filter((r): r is string => !!r))].sort(porownajRozmiary),
      oferty: g.map((o) => o.oferta),
      zdjecia: zdj,
    };
  });
  // Główna grupa zostaje pod dotychczasowym produktem (adres strony): ta z pierwszym zdjęciem produktu,
  // a gdy żadna — największa.
  const plikGlowny = zdjecieProduktu ? plikZdjecia(zdjecieProduktu) : "";
  let glowna = grupy.findIndex((g) => g.zdjecia.some((z) => plikZdjecia(z) === plikGlowny));
  if (glowna < 0) glowna = grupy.reduce((best, g, i) => (g.oferty.length > grupy[best].oferty.length ? i : best), 0);
  return { grupy, glowna };
}

export async function propozycjaPodzialu(sb: any, produktId: string, osobno = false): Promise<Propozycja> {
  const { data: p } = await sb.from("produkty").select("id, nazwa, zdjecie, rozmiary").eq("id", produktId).maybeSingle();
  if (!p) return { ok: false, blad: "Nie ma takiego produktu." };
  let oferty: OfertaPodzialu[];
  const pominiete: Pominieta[] = [];
  try {
    oferty = await ofertyProduktu(sb, produktId, pominiete);
  } catch (e) {
    return { ok: false, blad: `Nie udało się pobrać ofert z Allegro: ${e instanceof Error ? opisBledu(e.message) : "błąd"}` };
  }
  if (!oferty.length)
    return {
      ok: false,
      blad: pominiete.length
        ? `Nie udało się pobrać żadnej oferty z Allegro: ${pominiete.map((p) => `nr ${p.oferta}${p.rozmiar ? ` (rozm. ${p.rozmiar})` : ""} — ${p.blad}`).join("; ")}`
        : "Produkt nie jest powiązany z żadną ofertą Allegro.",
      ...(pominiete.length ? {} : { bezOfert: true }),
    };
  const { grupy, glowna } = await grupujOferty(oferty, p.zdjecie ?? null, osobno);
  // Rozmiary sklepu bez powiązanej oferty zostają przy głównym produkcie (nic nie znika).
  const zOfert = new Set(oferty.map((o) => o.rozmiar).filter(Boolean));
  const bezOferty = ((p.rozmiary ?? []) as string[]).map(String).filter((r) => !zOfert.has(r));
  return { ok: true, produkt: produktId, nazwa: p.nazwa, glowna, grupy, oferty, bezOferty, pominiete };
}

export type WynikPodzialu = { ok: boolean; blad?: string; produkty?: string[]; opisy?: string[]; linki?: LinkProduktu[] };

/** Wykonuje podział (świeże dane z Allegro, nie z przeglądarki) i wgrywa aktualne opisy. */
export async function wykonajPodzial(sb: any, produktId: string, osobno = false): Promise<WynikPodzialu> {
  const prop = await propozycjaPodzialu(sb, produktId, osobno);
  if (!prop.ok) return { ok: false, blad: prop.blad };
  const { data: src } = await sb.from("produkty").select("*").eq("id", produktId).maybeSingle();
  if (!src) return { ok: false, blad: "Nie ma takiego produktu." };
  const poOfercie = new Map(prop.oferty.map((o) => [o.oferta, o]));
  const stany = (g: GrupaPodzialu) => {
    const sr: Record<string, number> = {};
    for (const id of g.oferty) {
      const o = poOfercie.get(id)!;
      if (o.rozmiar) sr[o.rozmiar] = Math.max(sr[o.rozmiar] ?? 0, Math.max(0, Math.floor(o.sztuk) || 0));
    }
    return sr;
  };
  const suma = (sr: Record<string, number>) => Object.values(sr).reduce((a, b) => a + b, 0);
  const produkty = [produktId];

  for (const [i, g] of prop.grupy.entries()) {
    if (i === prop.glowna) continue;
    const pierwsza = poOfercie.get(g.oferty[0])!;
    const nowyId = "al-m-" + hash36(`${produktId}|${[...g.oferty].sort().join(",")}`);
    const sr = stany(g);
    const nazwa = ladnaNazwa(nazwaBezRozmiarow(pierwsza.nazwa)) || src.nazwa;
    const { kategoria, wiek } = kategoriaIWiek(g.rozmiary, {}, nazwa, src.kategoria as Kategoria);
    const { data: jest } = await sb.from("produkty").select("id").eq("id", nowyId).maybeSingle();
    if (!jest) {
      const { error } = await sb.from("produkty").insert({
        id: nowyId,
        allegro_id: nowyId.slice(3),
        nazwa,
        cena: pierwsza.cena || src.cena,
        kategoria,
        wiek,
        wiek_label: WIEK_LABEL[wiek],
        badge: null,
        rozmiary: g.rozmiary,
        kolor: g.kolor,
        zdjecie: g.zdjecia[0] ?? null,
        zdjecia: g.zdjecia,
        opis: pierwsza.opis,
        opis_html: pierwsza.opisHtml,
        opis_rozmiary: null,
        stan: suma(sr),
        stan_rozmiary: Object.keys(sr).length ? sr : null,
        ukryty: src.ukryty === true,
        hue: src.hue,
      });
      if (error) return { ok: false, blad: error.message, produkty };
    }
    // Oferty tej grupy (po numerze oferty, nie po rozmiarze — ten sam rozmiar może być w dwóch kolorach).
    for (const id of g.oferty) await sb.from("allegro_oferty").update({ produkt_id: nowyId }).eq("oferta_id", id);
    produkty.push(nowyId);
  }

  // Dotychczasowy produkt = główna grupa: jej rozmiary, stany, zdjęcia i kolor z Allegro.
  const g = prop.grupy[prop.glowna];
  const sr = stany(g);
  for (const r of prop.bezOferty) sr[r] = Number((src.stan_rozmiary ?? {})[r]) || 0;
  const rozmiaryGlownej = [...g.rozmiary, ...prop.bezOferty].sort(porownajRozmiary);
  const pop = src.poprawki && typeof src.poprawki === "object" ? { ...src.poprawki } : {};
  if (prop.grupy.length > 1 && g.kolor && normKolor(g.kolor) !== normKolor(src.kolor)) pop.kolor = g.kolor;
  const { error } = await sb
    .from("produkty")
    .update({
      rozmiary: rozmiaryGlownej,
      stan_rozmiary: Object.keys(sr).length ? sr : null,
      stan: suma(sr),
      // Opisy rozmiarów z ofert za chwilę pobierzemy świeże z Allegro; bez oferty — zostają.
      opis_rozmiary: prop.bezOferty.length ? Object.fromEntries(Object.entries(src.opis_rozmiary ?? {}).filter(([r]) => prop.bezOferty.includes(r))) : null,
      ...(g.zdjecia.length ? { zdjecia: g.zdjecia, zdjecie: g.zdjecia[0] } : {}),
      ...(prop.grupy.length > 1 && g.kolor ? { kolor: g.kolor } : {}),
      poprawki: Object.keys(pop).length ? pop : null,
    })
    .eq("id", produktId);
  if (error) return { ok: false, blad: error.message, produkty };
  // Zapamiętane także przy jednej grupie: scalanie nie przebuduje, a naprawa nie powtórzy się co dzień.
  await dodajRozdzielone(sb, produkty);

  // Prawidłowe opisy z Allegro (główny i każdego rozmiaru) — dla każdego produktu po podziale.
  const opisy: string[] = [];
  for (const id of produkty) {
    const r = await pobierzOpisZAllegro(sb, id);
    opisy.push(r.ok ? `${id}: opis z Allegro pobrany (${r.rozmiary.length ? `rozm. ${r.rozmiary.join(", ")}` : "główny"})` : `${id}: opis — ${r.blad}`);
  }
  return { ok: true, produkty, opisy, linki: await linkiProduktow(sb, produkty).catch(() => []) };
}
