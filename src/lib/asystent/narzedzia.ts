import type Anthropic from "@anthropic-ai/sdk";
import type { Produkt } from "@/data/produkty";
import { KATEGORIE_LABEL } from "@/data/produkty";
import { trafnoscFrazy, wyszukaj } from "@/lib/filtrowanie";
import { kluczWariantu } from "@/lib/warianty";
import { urlProduktu } from "@/lib/adresProduktu";
import { zdjecie } from "@/lib/zdjecia";
import { cenaPoRabacie } from "@/lib/zamowienieWspolne";
import { porownajRozmiary } from "@/lib/rozmiary";

// Narzędzia doradcy AI — tylko ODCZYT publicznego katalogu sklepu (nic nie zapisują, nic nie zamawiają).
// Wejście od modelu jest sprawdzane ręcznie (eager_input_streaming wyłącza walidację po stronie API).

export const DZIALY = ["niemowleta", "dziewczynki", "chlopcy", "dorosli"] as const;
type Dzial = (typeof DZIALY)[number];

export const NARZEDZIA: Anthropic.Tool[] = [
  {
    name: "szukaj_produktow",
    description:
      "Szuka produktów DOSTĘPNYCH w sklepie (na stanie). Zwraca do 12 wyników: id, nazwa, kolor, dział, cena, cena z kodem, rozmiary na stanie. Używaj krótkich fraz (np. „komplet”, „body”, „sweter męski”, „legginsy”). Filtr rozmiaru zwraca tylko produkty z tym rozmiarem na stanie.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        fraza: { type: "string", description: "Czego szukać, 1–4 słowa. Puste = wszystko w dziale/rozmiarze." },
        dzial: { type: "string", enum: [...DZIALY], description: "niemowleta (0–2 lata), dziewczynki, chlopcy, dorosli (odzież męska)" },
        rozmiar: { type: "string", description: "Rozmiar, np. „74”, „104”, „XL”." },
        cena_min: { type: "number" },
        cena_max: { type: "number" },
      },
    },
  },
  {
    name: "szczegoly_produktu",
    description: "Szczegóły jednego produktu po id: opis (skład, wymiary), wszystkie rozmiary z liczbą sztuk na stanie, cena, cena z kodem.",
    eager_input_streaming: true,
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "pokaz_produkty",
    description:
      "Pokazuje klientowi karty produktów (zdjęcie, cena, przyciski „Dodaj do koszyka” i „Kup teraz”). Podaj 1–4 produkty z wyników wyszukiwania; rozmiar — gdy wiadomo, o który chodzi (musi być na stanie).",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        produkty: {
          type: "array",
          maxItems: 4,
          items: { type: "object", properties: { id: { type: "string" }, rozmiar: { type: "string" } }, required: ["id"] },
        },
      },
      required: ["produkty"],
    },
  },
];

export type KartaCzatu = {
  id: string;
  nazwa: string;
  kolor: string | null;
  url: string;
  zdjecie: string;
  cena: number;
  cenaZKodem: number | null;
  kod: string | null;
  rozmiar: string | null;
  rozmiary: string[];
};

export type Promo = { kod: string; procent: number } | null;

export type WynikNarzedzia = {
  tresc: string; // JSON dla modelu
  blad?: boolean;
  karty?: KartaCzatu[]; // tylko pokaz_produkty
  bezWynikow?: string; // fraza, dla której nic nie znaleziono (do panelu „czego szukają, a nie mamy”)
  ceny?: number[]; // kwoty, które model mógł zobaczyć (do sprawdzania cen w odpowiedzi)
};

const tekst = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const liczba = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100000 ? v : undefined);

export function rozmiaryNaStanie(p: Produkt): string[] {
  const r = p.rozmiary ?? [];
  if (!r.length) return [];
  const sr = p.stanRozmiary;
  return r.filter((x) => (sr ? (sr[x] ?? 0) > 0 : (p.stan ?? 1) > 0)).sort(porownajRozmiary);
}
const dostepny = (p: Produkt) => !p.ukryty && (p.stan ?? 1) > 0 && (!(p.rozmiary ?? []).length || rozmiaryNaStanie(p).length > 0);
const cenaKod = (cena: number, promo: Promo) => (promo ? cenaPoRabacie(cena, promo.procent) : null);
const bezHtml = (h: string) =>
  h.replace(/<(br|\/p|\/h\d|\/li)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
const pasujeRozmiar = (a: string, b: string) => a.toLowerCase().replace(/\s/g, "") === b.toLowerCase().replace(/\s/g, "");

export function szukajProduktow(katalog: Produkt[], wej: Record<string, unknown>, promo: Promo): WynikNarzedzia {
  const fraza = tekst(wej.fraza, 60) ?? "";
  const dzial = DZIALY.includes(wej.dzial as Dzial) ? (wej.dzial as Dzial) : undefined;
  const rozmiar = tekst(wej.rozmiar, 12);
  const min = liczba(wej.cena_min);
  const max = liczba(wej.cena_max);

  let lista = katalog.filter(dostepny);
  if (fraza) lista = [...wyszukaj(lista, fraza).lista].sort((a, b) => trafnoscFrazy(b, fraza) - trafnoscFrazy(a, fraza));
  if (dzial) lista = lista.filter((p) => p.kategoria === dzial);
  if (rozmiar) lista = lista.filter((p) => rozmiaryNaStanie(p).some((r) => pasujeRozmiar(r, rozmiar)));
  if (min !== undefined) lista = lista.filter((p) => p.cena >= min);
  if (max !== undefined) lista = lista.filter((p) => (cenaKod(p.cena, promo) ?? p.cena) <= max);

  // Najwyżej 2 kolory jednego modelu — żeby wyniki były różnorodne.
  const naModel = new Map<string, number>();
  const wynik: Produkt[] = [];
  for (const p of lista) {
    const k = kluczWariantu(p);
    if ((naModel.get(k) ?? 0) >= 2) continue;
    naModel.set(k, (naModel.get(k) ?? 0) + 1);
    wynik.push(p);
    if (wynik.length >= 12) break;
  }
  const items = wynik.map((p) => ({
    id: p.id,
    nazwa: p.nazwa,
    kolor: p.kolor ?? null,
    dzial: p.kategoria,
    cena: p.cena,
    cena_z_kodem: cenaKod(p.cena, promo),
    rozmiary_na_stanie: rozmiaryNaStanie(p),
  }));
  return {
    tresc: JSON.stringify({ liczba_wynikow: lista.length, pokazane: items.length, produkty: items }),
    bezWynikow: lista.length === 0 ? [fraza, rozmiar && `rozm. ${rozmiar}`].filter(Boolean).join(" ") || "(wszystko)" : undefined,
    ceny: items.flatMap((i) => [i.cena, i.cena_z_kodem ?? i.cena]),
  };
}

/** Rozmiar, którego dotyczą wymiary w ogólnym opisie (oferty scalone z Allegro: opis z jednej oferty). */
export function rozmiarWymiarowOpisu(opis: string, rozmiary: string[]): string | null {
  const m = opis.match(/(?:WZROST|ROZMIAR)\s*:?\s*(\d{2,3})(?:\s*-\s*\d{2,3})?\s*(?:cm|CM)/);
  return m && rozmiary.includes(m[1]) ? m[1] : null;
}

/** Liczby z wymiarów w opisie rozmiaru (do wykrycia opisów przepisanych z jednego rozmiaru). */
const liczbyWymiarow = (t: string) => (t.match(/(?:pach|całkowit|kroku|pasie|rękawa)[^\d]{0,30}(\d{2,3})/gi) ?? []).map((x) => x.replace(/\D/g, "")).join(",");

export function szczegolyProduktu(katalog: Produkt[], wej: Record<string, unknown>, promo: Promo): WynikNarzedzia {
  const id = tekst(wej.id, 80);
  const p = id ? katalog.find((x) => x.id === id && !x.ukryty) : undefined;
  if (!p) return { tresc: JSON.stringify({ blad: "Nie ma takiego produktu." }), blad: true };
  const opis = bezHtml(p.opisHtml || p.opis || "").slice(0, 1500);
  const rozm = (p.rozmiary ?? []).slice().sort(porownajRozmiary);
  const wymiary: Record<string, string> = {};
  for (const r of rozmiaryNaStanie(p).slice(0, 6)) {
    const h = p.opisRozmiary?.[r];
    if (h) wymiary[r] = bezHtml(h).slice(-600); // wymiary są zwykle na końcu opisu rozmiaru
  }
  const uwagi: string[] = [];
  const doRozmiaru = rozm.length > 1 && !Object.keys(wymiary).length ? rozmiarWymiarowOpisu(opis, rozm) : null;
  if (doRozmiaru)
    uwagi.push(`Wymiary w opisie dotyczą TYLKO rozmiaru ${doRozmiaru}. Dla pozostałych rozmiarów nie znamy dokładnych wymiarów — nie przypisuj im tych liczb (możesz odesłać do sprzedawcy).`);
  const zestawy = Object.values(wymiary).map(liczbyWymiarow).filter(Boolean);
  if (zestawy.length >= 2 && new Set(zestawy).size === 1)
    uwagi.push("Opisy kilku rozmiarów mają IDENTYCZNE wymiary — prawdopodobnie przepisane z jednego rozmiaru. Nie podawaj ich jako pewnych; dobieraj rozmiar po wzroście i zaproponuj kontakt ze sprzedawcą.");
  return {
    tresc: JSON.stringify({
      id: p.id,
      nazwa: p.nazwa,
      kolor: p.kolor ?? null,
      dzial: KATEGORIE_LABEL[p.kategoria],
      wiek: p.wiekLabel,
      cena: p.cena,
      cena_z_kodem: cenaKod(p.cena, promo),
      rozmiary: rozm.map((r) => ({ rozmiar: r, sztuk: p.stanRozmiary ? p.stanRozmiary[r] ?? 0 : p.stan ?? null })),
      opis,
      opisy_rozmiarow: wymiary,
      ...(uwagi.length ? { uwagi } : {}),
    }),
    ceny: [p.cena, cenaKod(p.cena, promo) ?? p.cena],
  };
}

export function pokazProdukty(katalog: Produkt[], wej: Record<string, unknown>, promo: Promo): WynikNarzedzia {
  const lista = Array.isArray(wej.produkty) ? (wej.produkty as unknown[]).slice(0, 4) : [];
  const karty: KartaCzatu[] = [];
  const odrzucone: string[] = [];
  for (const x of lista) {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = tekst(o.id, 80);
    const p = id ? katalog.find((q) => q.id === id) : undefined;
    if (!p || !dostepny(p)) {
      odrzucone.push(`${id ?? "?"}: niedostępny`);
      continue;
    }
    if (karty.some((k) => k.id === p.id)) continue;
    const naStanie = rozmiaryNaStanie(p);
    const chciany = tekst(o.rozmiar, 12);
    const rozmiar = chciany ? naStanie.find((r) => pasujeRozmiar(r, chciany)) ?? null : naStanie.length === 1 ? naStanie[0] : null;
    if (chciany && !rozmiar) odrzucone.push(`${p.id}: rozmiar ${chciany} niedostępny (na stanie: ${naStanie.join(", ") || "brak"})`);
    karty.push({
      id: p.id,
      nazwa: p.nazwa,
      kolor: p.kolor ?? null,
      url: urlProduktu(p),
      zdjecie: zdjecie(p.zdjecie, "s360"),
      cena: p.cena,
      cenaZKodem: cenaKod(p.cena, promo),
      kod: promo?.kod ?? null,
      rozmiar,
      rozmiary: naStanie,
    });
  }
  return {
    tresc: JSON.stringify({ pokazano: karty.map((k) => `${k.id}${k.rozmiar ? ` (rozm. ${k.rozmiar})` : ""}`), uwagi: odrzucone }),
    karty,
    blad: karty.length === 0,
    ceny: karty.flatMap((k) => [k.cena, k.cenaZKodem ?? k.cena]),
  };
}

export function wykonaj(nazwa: string, wej: unknown, katalog: Produkt[], promo: Promo): WynikNarzedzia {
  const w = wej && typeof wej === "object" && !Array.isArray(wej) ? (wej as Record<string, unknown>) : null;
  if (!w) return { tresc: JSON.stringify({ blad: "INVALID_JSON" }), blad: true };
  if (nazwa === "szukaj_produktow") return szukajProduktow(katalog, w, promo);
  if (nazwa === "szczegoly_produktu") return szczegolyProduktu(katalog, w, promo);
  if (nazwa === "pokaz_produkty") return pokazProdukty(katalog, w, promo);
  return { tresc: JSON.stringify({ blad: "Nieznane narzędzie." }), blad: true };
}
