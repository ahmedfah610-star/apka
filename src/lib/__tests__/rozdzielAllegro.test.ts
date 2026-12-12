import { describe, expect, it, vi, beforeEach } from "vitest";

type Wiersz = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let baza: Record<string, Wiersz[]>;

function zapytanie(tabela: string) {
  const filtry: ((w: Wiersz) => boolean)[] = [];
  const wynik = () => baza[tabela].filter((w) => filtry.every((f) => f(w)));
  const api: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  api.select = () => api;
  api.eq = (k: string, v: unknown) => (filtry.push((w) => w[k] === v), api);
  api.limit = async () => ({ data: wynik(), error: null });
  api.maybeSingle = async () => ({ data: wynik()[0] ?? null, error: null });
  api.insert = async (w: Wiersz) => (baza[tabela].push({ ...w }), { error: null });
  api.upsert = async (w: Wiersz) => {
    baza[tabela] = baza[tabela].filter((x) => x.klucz !== w.klucz).concat({ ...w });
    return { error: null };
  };
  api.update = (zmiany: Wiersz) => {
    const f: ((w: Wiersz) => boolean)[] = [];
    const u: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    u.eq = (k: string, v: unknown) => (f.push((w) => w[k] === v), u);
    u.then = (ok: (r: { error: null }) => void) => {
      baza[tabela] = baza[tabela].map((w) => (f.every((x) => x(w)) ? { ...w, ...zmiany } : w));
      ok({ error: null });
    };
    return u;
  };
  return api;
}
const sb = { from: zapytanie };

// Oferty na Allegro: czarny sweter (M, L — to samo zdjęcie) i morski (XL, XXL), kolor „inny” w każdej.
const Z = (f: string) => `https://a.allegroimg.com/original/aa/${f}`;
const oferta = (id: string, rozmiar: string, zdj: string, sztuk: number) => ({
  id,
  name: `Sweter męski cienki półgolf z zamkiem lekki klasyczny ${rozmiar}`,
  sellingMode: { price: { amount: "55.00" } },
  stock: { available: sztuk },
  parameters: [
    { name: "Rozmiar", values: [rozmiar] },
    { name: "Kolor", values: ["inny"] },
  ],
  images: [{ url: Z(zdj) }, { url: Z(`${id}-detal`) }],
  description: { sections: [{ items: [{ type: "TEXT", content: `<p>Sweter ${zdj} — rozmiar ${rozmiar}, wymiary…</p>` }] }] },
});
const OFERTY: Record<string, unknown> = {
  "1": oferta("1", "M", "czarny", 1),
  "2": oferta("2", "L", "czarny", 2),
  "3": oferta("3", "XL", "morski", 1),
  "4": oferta("4", "XXL", "morski", 3),
};
vi.mock("@/lib/allegroImport", async (orig) => ({
  ...(await orig<typeof import("@/lib/allegroImport")>()),
  szczegoly: async (id: string) => OFERTY[id],
}));
vi.mock("@/lib/odciskZdjecia", () => ({ wspolneZdjecie: async () => false }));

const { propozycjaPodzialu, wykonajPodzial } = await import("@/lib/rozdzielAllegro");

beforeEach(() => {
  baza = {
    produkty: [
      {
        id: "al-m-i49ju7",
        nazwa: "Sweter męski cienki półgolf z zamkiem lekki klasyczny",
        cena: 55,
        kategoria: "dorosli",
        kolor: "inny",
        rozmiary: ["M", "L", "XL", "XXL"],
        stan: 4,
        stan_rozmiary: { M: 1, L: 1, XL: 1, XXL: 1 },
        zdjecie: Z("czarny"),
        zdjecia: [Z("czarny"), Z("morski"), Z("1-detal")],
        opis_html: "<p>stary opis</p>",
        opis_rozmiary: { M: "<p>stary</p>" },
        poprawki: { opisHtml: "<p>poprawka</p>" },
        hue: 90,
        ukryty: false,
      },
    ],
    allegro_oferty: ["1", "2", "3", "4"].map((id, i) => ({ oferta_id: id, produkt_id: "al-m-i49ju7", rozmiar: ["M", "L", "XL", "XXL"][i] })),
    ustawienia: [],
  };
});

describe("rozdziel według Allegro", () => {
  it("podgląd: dwie rzeczy po zdjęciach, czarny zostaje (pierwsze zdjęcie produktu)", async () => {
    const p = await propozycjaPodzialu(sb, "al-m-i49ju7");
    if (!p.ok) throw new Error(p.blad);
    expect(p.grupy.map((g) => g.rozmiary)).toEqual([
      ["M", "L"],
      ["XL", "XXL"],
    ]);
    expect(p.glowna).toBe(0);
  });

  it("wykonanie: osobny produkt dla morskiego, oferty przepięte, świeże opisy, trwałe", async () => {
    const r = await wykonajPodzial(sb, "al-m-i49ju7");
    expect(r.ok).toBe(true);
    const [glowny, nowy] = r.produkty!.map((id) => baza.produkty.find((p) => p.id === id)!);
    expect(glowny.rozmiary).toEqual(["M", "L"]);
    expect(glowny.stan_rozmiary).toEqual({ M: 1, L: 2 });
    expect(glowny.zdjecia.every((z: string) => !z.includes("morski"))).toBe(true);
    expect(glowny.opis_rozmiary.L).toContain("czarny — rozmiar L");
    expect(glowny.poprawki).toBeNull(); // stara poprawka opisu zdjęta — obowiązuje opis z Allegro
    expect(nowy.rozmiary).toEqual(["XL", "XXL"]);
    expect(nowy.stan).toBe(4);
    expect(nowy.zdjecie).toBe(Z("morski"));
    expect(nowy.opis_rozmiary.XXL).toContain("morski — rozmiar XXL");
    expect(baza.allegro_oferty.map((o) => o.produkt_id)).toEqual(["al-m-i49ju7", "al-m-i49ju7", nowy.id, nowy.id]);
    expect(baza.ustawienia.find((u) => u.klucz === "rozdzielone_produkty")!.wartosc.ids).toEqual(expect.arrayContaining([glowny.id, nowy.id]));
    // Powtórka nie dubluje (te same oferty → ten sam produkt).
    await wykonajPodzial(sb, nowy.id);
    expect(baza.produkty).toHaveLength(2);
  });
});
