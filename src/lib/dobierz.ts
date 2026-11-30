import type { Produkt } from "@/data/produkty";
import { kluczWariantu } from "@/lib/warianty";
import { zdjeciaDoReklamy } from "@/lib/feedEtykiety";
import { WYKLUCZONE_Z_REKLAM } from "@/data/wykluczoneZReklam";

// „Dobierz do darmowej dostawy” w koszyku: głównie droższe produkty z porządnymi zdjęciami,
// zawsze w rozmiarze, który klient już ma w koszyku (i który jest na stanie), z tych samych działów.
// Jakość zdjęć: ręcznie wybrane ujęcie reklamowe (data/zdjeciaReklamowe) i liczba zdjęć w galerii.
// Najpierw produkty z ceną co najmniej środkową w dziale i galerią ≥ 3 zdjęć. Tańsze niż środkowa
// cena — tylko awaryjnie, gdy droższych jest mniej niż 2. Jeden kolor z modelu, nic z koszyka.

export type Propozycja = { produkt: Produkt; rozmiar?: string };
type Pozycja = { id: string; rozmiar?: string };
type Kandydat = Propozycja & { ocena: number; poziom: number; drozszy: boolean };

const liczbaZdjec = (p: Produkt) => p.zdjecia?.length ?? (p.zdjecie ? 1 : 0);
const nazwa = (p: Produkt) => p.nazwa.toLowerCase().replace(/\s+/g, " ").trim();

/** Ocena propozycji: cena + bonus za wybrane zdjęcie reklamowe i pełną galerię. */
export function ocenaPropozycji(p: Produkt, zdjecieTop: boolean): number {
  return p.cena + (zdjecieTop ? 20 : 0) + Math.min(liczbaZdjec(p), 8) * 1.5;
}

export function propozycjeDoDarmowej(
  katalog: Produkt[],
  koszyk: { poz: Pozycja; produkt: Produkt }[],
  brakuje: number,
  ile = 4,
): Propozycja[] {
  if (brakuje <= 0 || !koszyk.length) return [];
  const wKoszyku = new Set(koszyk.map((k) => k.produkt.id));
  const modeleWKoszyku = new Set(koszyk.map((k) => kluczWariantu(k.produkt)));
  const nazwyWKoszyku = new Set(koszyk.map((k) => nazwa(k.produkt)));
  const dzialy = new Set(koszyk.map((k) => k.produkt.kategoria));
  const rozmiary = koszyk.map((k) => k.poz.rozmiar).filter((r): r is string => !!r);

  // Środkowa cena dostępnych produktów w każdym dziale z koszyka — „droższe” = co najmniej tyle.
  const srodek = new Map<string, number>();
  for (const d of dzialy) {
    const ceny = katalog.filter((p) => p.kategoria === d && !p.ukryty && (p.stan ?? 1) > 0).map((p) => p.cena).sort((a, b) => a - b);
    srodek.set(d, ceny.length ? ceny[Math.floor(ceny.length / 2)] : 0);
  }

  const kandydaci: Kandydat[] = [];
  for (const p of katalog) {
    if (p.ukryty || wKoszyku.has(p.id) || !dzialy.has(p.kategoria) || !(p.cena > 0)) continue;
    if (typeof p.stan === "number" && p.stan <= 0) continue;
    if (WYKLUCZONE_Z_REKLAM[p.id]) continue; // produkty, które kosztowały bez sprzedaży
    if (modeleWKoszyku.has(kluczWariantu(p)) || nazwyWKoszyku.has(nazwa(p))) continue;
    let rozmiar: string | undefined;
    if (p.rozmiary?.length) {
      // Rozmiar z koszyka, który jest na stanie; produkty bez pasującego rozmiaru pomijamy.
      rozmiar = rozmiary.find((x) => p.rozmiary!.includes(x) && (p.stanRozmiary ? (p.stanRozmiary[x] ?? 0) > 0 : true));
      if (!rozmiar) continue;
    }
    const top = zdjeciaDoReklamy(p).top;
    const drozszy = p.cena >= (srodek.get(p.kategoria) ?? 0);
    const galeria = liczbaZdjec(p) >= 3 || top;
    // 0 = droższy z porządnymi zdjęciami, 1 = jedno z dwóch, 2 = reszta.
    const poziom = drozszy && galeria ? 0 : drozszy || galeria ? 1 : 2;
    kandydaci.push({ produkt: p, rozmiar, ocena: ocenaPropozycji(p, top), poziom, drozszy });
  }
  kandydaci.sort((a, b) => a.poziom - b.poziom || b.ocena - a.ocena);

  const wynik: Propozycja[] = [];
  const modele = new Set<string>();
  const wybierz = (lista: Kandydat[]) => {
    for (const k of lista) {
      if (wynik.length >= ile) break;
      // Ten sam model w innym kolorze bywa osobną ofertą (inny model w danych, ta sama nazwa) — po nazwie też.
      const m = kluczWariantu(k.produkt);
      const n = nazwa(k.produkt);
      if (modele.has(m) || modele.has(n)) continue;
      modele.add(m);
      modele.add(n);
      wynik.push({ produkt: k.produkt, rozmiar: k.rozmiar });
    }
  };
  wybierz(kandydaci.filter((k) => k.drozszy));
  // Tańsze tylko awaryjnie (mały dział, rzadki rozmiar) — lepiej 2 propozycje niż żadna.
  if (wynik.length < 2) wybierz(kandydaci.filter((k) => !k.drozszy));
  return wynik;
}
