import type { Produkt } from "@/data/produkty";
import { kluczWariantu } from "@/lib/warianty";

// „Do kompletu”: do męskiej góry (sweter, golf, bluza…) proponujemy męskie spodnie, do spodni — górę.
// Tylko dział „dorosli” (same ubrania męskie). Zawsze w rozmiarze, który pasuje do wybranego
// i jest na stanie; najpierw różne modele (żeby nie były to 3 kolory tych samych spodni).

export type CzescStroju = "gora" | "dol";
/** Czego szukamy do produktu: spodni (do góry), góry (do spodni) albo swetra (do eleganckiej koszuli). */
export type Szukana = CzescStroju | "sweter";
export type PropozycjaKompletu = { produkt: Produkt; rozmiar?: string };

const DOL = /\b(spodnie|spodenki|joggery|szorty|legginsy|bojówki)\b/i;
const GORA = /\b(sweter|sweterek|golf|bluza|bluzka|koszula|koszulka|t-?shirt|kamizelka|kurtka|polo|longsleeve)\b/i;
// Koszula (nie koszulka): do eleganckiej koszuli pasuje sweter, nie spodnie dresowe.
const KOSZULA = /\bkoszul[aei]\b/i;
const SWETER = /\b(sweter|sweterek|golf)\b/i;

/** Czego szukać do produktu (null = produkt bez propozycji). */
export function szukanaDla(p: Pick<Produkt, "nazwa" | "kategoria">): Szukana | null {
  if (!maKomplet(p)) return null;
  if (KOSZULA.test(p.nazwa)) return "sweter";
  return czescStroju(p) === "gora" ? "dol" : "gora";
}

function pasujeDo(x: Pick<Produkt, "nazwa">, szukana: Szukana): boolean {
  if (szukana === "sweter") return SWETER.test(x.nazwa) && !KOSZULA.test(x.nazwa);
  // Do spodni dresowych proponujemy swetry i bluzy — nie eleganckie koszule.
  if (szukana === "gora") return czescStroju(x) === "gora" && !KOSZULA.test(x.nazwa);
  return czescStroju(x) === szukana;
}

export function czescStroju(p: Pick<Produkt, "nazwa">): CzescStroju | null {
  if (DOL.test(p.nazwa)) return "dol";
  if (GORA.test(p.nazwa)) return "gora";
  return null;
}

/** Czy produkt dostaje propozycje „do kompletu” (męska góra albo męskie spodnie). */
export function maKomplet(p: Pick<Produkt, "nazwa" | "kategoria">): boolean {
  return p.kategoria === "dorosli" && czescStroju(p) !== null;
}

/** „xxl” → „2XL”, „3xl” → „3XL”, „M,” → „M”; rozmiar łączony „L/XL” rozbity na części. */
function czesciRozmiaru(r: string): string[] {
  // Koszula „41/42 (L/XL)” → liczy się litera w nawiasie (kołnierzyk nie pasuje do spodni ani swetrów).
  const wNawiasie = r.match(/\(([^)]+)\)/);
  if (wNawiasie) r = wNawiasie[1];
  return r
    .toUpperCase()
    .split(/[/\\-]/)
    .map((s) => s.replace(/[^0-9A-Z]/g, ""))
    .map((s) => (s === "XXL" ? "2XL" : s === "XXXL" ? "3XL" : s))
    .filter(Boolean);
}

/** 2 = ten sam rozmiar, 1 = rozmiary się zazębiają (L ↔ L/XL, M/L ↔ L/XL), 0 = nie pasuje. */
export function zgodnoscRozmiaru(a: string, b: string): 0 | 1 | 2 {
  const x = czesciRozmiaru(a);
  const y = czesciRozmiaru(b);
  if (!x.length || !y.length) return 0;
  if (x.join("/") === y.join("/")) return 2;
  return x.some((s) => y.includes(s)) ? 1 : 0;
}

const naStanie = (p: Produkt, r: string) => (p.stanRozmiary ? (p.stanRozmiary[r] ?? 0) > 0 : (p.stan ?? 1) > 0);

/** Kandydaci do kompletu dla produktu (na serwerze; do przeglądarki trafia tylko ta krótka lista). */
export function kandydaciDoKompletu(p: Produkt, katalog: Produkt[], ile = 24): Produkt[] {
  const szukana = szukanaDla(p);
  if (!szukana) return [];
  return katalog
    .filter((x) => x.id !== p.id && !x.ukryty && x.kategoria === p.kategoria && x.cena > 0 && (x.stan ?? 1) > 0 && pasujeDo(x, szukana))
    .sort((a, b) => (b.stan ?? 0) - (a.stan ?? 0))
    .slice(0, ile)
    .map((x) => ({
      id: x.id,
      nazwa: x.nazwa,
      cena: x.cena,
      kategoria: x.kategoria,
      wiek: x.wiek,
      wiekLabel: x.wiekLabel,
      zdjecie: x.zdjecie ?? x.zdjecia?.[0] ?? null,
      kolor: x.kolor ?? null,
      rozmiary: x.rozmiary,
      stan: x.stan,
      stanRozmiary: x.stanRozmiary ?? null,
      hue: x.hue,
      rodzina: x.rodzina,
      model: x.model,
    }));
}

/**
 * Propozycje do kompletu w rozmiarze `rozmiar` (rozmiar wybranej góry/spodni). Rozmiar propozycji:
 * ten sam, a gdy go nie ma — zazębiający się (L → L/XL). Pomijamy to, co już jest w koszyku.
 */
export function propozycjeDoKompletu(
  kandydaci: Produkt[],
  rozmiar: string | undefined,
  pomin: Set<string> = new Set(),
  ile = 3,
): PropozycjaKompletu[] {
  const trafienia: (PropozycjaKompletu & { zgodnosc: number })[] = [];
  for (const k of kandydaci) {
    if (pomin.has(k.id)) continue;
    if (!k.rozmiary?.length) {
      trafienia.push({ produkt: k, zgodnosc: 0 });
      continue;
    }
    if (!rozmiar) continue;
    let najlepszy: { r: string; z: number } | null = null;
    for (const r of k.rozmiary) {
      const z = zgodnoscRozmiaru(rozmiar, r);
      if (z > 0 && naStanie(k, r) && (!najlepszy || z > najlepszy.z)) najlepszy = { r, z };
    }
    if (najlepszy) trafienia.push({ produkt: k, rozmiar: najlepszy.r, zgodnosc: najlepszy.z });
  }
  trafienia.sort((a, b) => b.zgodnosc - a.zgodnosc);

  // Najpierw różne modele, potem (gdy brakuje) inne kolory tych samych.
  const wynik: PropozycjaKompletu[] = [];
  const modele = new Set<string>();
  const nazwa = (p: Produkt) => p.nazwa.toLowerCase().replace(/\s+/g, " ").trim();
  for (const t of trafienia) {
    if (wynik.length >= ile) break;
    const m = kluczWariantu(t.produkt);
    const n = nazwa(t.produkt);
    if (modele.has(m) || modele.has(n)) continue;
    modele.add(m);
    modele.add(n);
    wynik.push({ produkt: t.produkt, rozmiar: t.rozmiar });
  }
  for (const t of trafienia) {
    if (wynik.length >= ile) break;
    if (!wynik.some((w) => w.produkt.id === t.produkt.id)) wynik.push({ produkt: t.produkt, rozmiar: t.rozmiar });
  }
  return wynik;
}

/**
 * Koszyk: jest męska góra, a nie ma spodni (albo odwrotnie) → propozycje brakującej części
 * w rozmiarze pierwszej takiej pozycji. Gdy w koszyku są obie części — nic nie proponujemy.
 */
export function kompletDoKoszyka(
  katalog: Produkt[],
  koszyk: { poz: { id: string; rozmiar?: string }; produkt: Produkt }[],
  ile = 3,
): { szukana: Szukana; rozmiar?: string; propozycje: PropozycjaKompletu[] } | null {
  const meskie = koszyk.filter((k) => maKomplet(k.produkt));
  if (!meskie.length) return null;
  const koszule = meskie.filter((k) => KOSZULA.test(k.produkt.nazwa));
  const reszta = meskie.filter((k) => !KOSZULA.test(k.produkt.nazwa));
  // Same koszule → sweter do koszuli (chyba że sweter już jest). Inaczej jak dotąd: góra ↔ spodnie.
  if (!reszta.length) {
    if (koszyk.some((k) => SWETER.test(k.produkt.nazwa))) return null;
  } else {
    const czesci = new Set(reszta.map((k) => czescStroju(k.produkt)));
    if (czesci.size > 1) return null;
  }
  const baza = reszta[0] ?? koszule[0];
  const szukana = szukanaDla(baza.produkt);
  if (!szukana) return null;
  const kandydaci = kandydaciDoKompletu(baza.produkt, katalog);
  const propozycje = propozycjeDoKompletu(kandydaci, baza.poz.rozmiar, new Set(koszyk.map((k) => k.produkt.id)), ile);
  return propozycje.length ? { szukana, rozmiar: baza.poz.rozmiar, propozycje } : null;
}
