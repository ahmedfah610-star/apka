import { describe, expect, it, vi, beforeEach } from "vitest";

// Udawana baza dla scalProdukty: produkty, powiązania ofert, ustawienia.
type Wiersz = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let baza: Record<string, Wiersz[]>;

function zapytanie(tabela: string) {
  const filtry: ((w: Wiersz) => boolean)[] = [];
  const wynik = () => baza[tabela].filter((w) => filtry.every((f) => f(w)));
  const api: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  api.select = () => api;
  api.like = (k: string, wzor: string) => (filtry.push((w) => String(w[k]).startsWith(wzor.replace("%", ""))), api);
  api.eq = (k: string, v: unknown) => (filtry.push((w) => w[k] === v), api);
  api.not = (k: string, op: string, v: unknown) => {
    if (op === "is") filtry.push((w) => w[k] !== null && w[k] !== undefined);
    if (op === "like") filtry.push((w) => !String(w[k]).startsWith(String(v).replace("%", "")));
    return api;
  };
  api.in = (k: string, vs: unknown[]) => (filtry.push((w) => vs.includes(w[k])), api);
  api.order = () => api;
  api.range = async () => ({ data: wynik(), error: null });
  api.maybeSingle = async () => ({ data: wynik()[0] ?? null, error: null });
  api.upsert = async (ws: Wiersz[] | Wiersz) => {
    for (const w of Array.isArray(ws) ? ws : [ws]) baza[tabela] = baza[tabela].filter((x) => x.id !== w.id).concat({ ...w });
    return { error: null };
  };
  api.delete = () => {
    const d: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    const f: ((w: Wiersz) => boolean)[] = [];
    d.like = (k: string, wzor: string) => (f.push((w) => String(w[k]).startsWith(wzor.replace("%", ""))), d);
    d.not = (k: string, _op: string, v: string) => (f.push((w) => !String(w[k]).startsWith(v.replace("%", ""))), d);
    d.in = (k: string, vs: unknown[]) => (f.push((w) => vs.includes(w[k])), d);
    d.then = (ok: (r: { error: null }) => void) => {
      baza[tabela] = baza[tabela].filter((w) => !f.every((x) => x(w)));
      ok({ error: null });
    };
    return d;
  };
  return api;
}
vi.mock("@/lib/supabase", () => ({ sbService: () => ({ from: zapytanie }) }));

const { scalProdukty, kluczScalania, hash36 } = await import("@/lib/allegroImport");

const wspolne = { nazwa: "Kamizelka bezrękawnik sweterkowa dla dziewczynki", kolor: "biały (ecru)", cena: 25, kategoria: "dziewczynki", opis: null, opis_html: null, badge: null, ukryty: false };
const swiezy = (oferta: string, rozmiar: string, zdj: string) => ({
  ...wspolne,
  id: `al-${oferta}`,
  oferta,
  rozmiary: [rozmiar],
  stan_rozmiary: { [rozmiar]: 1 },
  zdjecia: [zdj],
  zdjecie: zdj,
  opis_rozmiary: null,
});
const ID_KLUCZA = "al-m-" + hash36(kluczScalania({ ...wspolne }));

beforeEach(() => {
  baza = {
    produkty: [
      // Dwa różne produkty o identycznym tytule, kolorze i cenie (po rozdzieleniu).
      { ...wspolne, id: ID_KLUCZA, rozmiary: ["80"], stan_rozmiary: { "80": 1 }, zdjecia: ["babelki.jpg"], zdjecie: "babelki.jpg", opis_rozmiary: null },
      { ...wspolne, id: "al-m-warkocz", rozmiary: ["92"], stan_rozmiary: { "92": 1 }, zdjecia: ["warkocz.jpg"], zdjecie: "warkocz.jpg", opis_rozmiary: null },
      // Pełny import z Allegro: świeże wiersze ofert.
      swiezy("1", "80", "babelki.jpg"),
      swiezy("2", "92", "warkocz.jpg"),
      swiezy("3", "98", "inny.jpg"), // nowa oferta, jeszcze bez powiązania
    ],
    allegro_oferty: [
      { oferta_id: "1", produkt_id: ID_KLUCZA, rozmiar: "80" },
      { oferta_id: "2", produkt_id: "al-m-warkocz", rozmiar: "92" },
    ],
    ustawienia: [],
  };
});

describe("scalanie przy imporcie trzyma się zapisanych powiązań", () => {
  it("nie skleja z powrotem dwóch rzeczy o tym samym tytule, kolorze i cenie", async () => {
    const r = await scalProdukty();
    expect(r.ok).toBe(true);
    const p = (id: string) => baza.produkty.find((x) => x.id === id);
    expect(p(ID_KLUCZA)?.rozmiary).toEqual(["80"]);
    expect(p("al-m-warkocz")?.rozmiary).toEqual(["92"]);
    // Oferta bez powiązania nie nadpisuje istniejącego produktu — dopasuje ją synchronizacja.
    expect(baza.produkty.some((x) => (x.rozmiary ?? []).includes("98"))).toBe(false);
    // Świeże wiersze ofert są sprzątnięte.
    expect(baza.produkty.filter((x) => !String(x.id).startsWith("al-m-"))).toHaveLength(0);
  });
});
