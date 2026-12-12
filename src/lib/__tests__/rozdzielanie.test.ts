import { describe, expect, it, beforeEach } from "vitest";
import { idOdlaczonego, odlaczRozmiary } from "@/lib/rozdzielanie";
import { rozdzieloneId } from "@/lib/rozdzieloneProdukty";

type Wiersz = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let baza: Record<string, Wiersz[]>;

// Udawana baza: tylko wywołania używane przez lib/rozdzielanie.
function zapytanie(tabela: string) {
  const filtry: ((w: Wiersz) => boolean)[] = [];
  const wynik = () => baza[tabela].filter((w) => filtry.every((f) => f(w)));
  const api: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  api.select = () => api;
  api.eq = (k: string, v: unknown) => (filtry.push((w) => w[k] === v), api);
  api.maybeSingle = async () => ({ data: wynik()[0] ?? null, error: null });
  api.insert = async (w: Wiersz) => (baza[tabela].push({ ...w }), { error: null });
  api.upsert = async (w: Wiersz) => {
    baza[tabela] = baza[tabela].filter((x) => x.klucz !== w.klucz).concat({ ...w });
    return { error: null };
  };
  api.update = (zmiany: Wiersz) => {
    const u: any = { filtry: [] as ((w: Wiersz) => boolean)[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
    u.eq = (k: string, v: unknown) => {
      u.filtry.push((w: Wiersz) => w[k] === v);
      return u;
    };
    u.then = (ok: (r: { error: null }) => void) => {
      baza[tabela] = baza[tabela].map((w) => (u.filtry.every((f: (w: Wiersz) => boolean) => f(w)) ? { ...w, ...zmiany } : w));
      ok({ error: null });
    };
    return u;
  };
  return api;
}
const sb = { from: zapytanie };

const Z = (h: string) => `https://a.allegroimg.com/original/11aaaa/${h}`;
beforeEach(() => {
  baza = {
    produkty: [
      {
        id: "al-m-kam",
        nazwa: "Kamizelka bezrękawnik sweterkowa dla dziewczynki",
        cena: 25,
        kategoria: "dziewczynki",
        kolor: "biały (ecru)",
        rozmiary: ["80", "92", "98"],
        stan: 3,
        stan_rozmiary: { "80": 1, "92": 1, "98": 1 },
        zdjecia: [Z("babelki1"), Z("warkocz1"), Z("babelki2")],
        zdjecie: Z("babelki1"),
        opis_html: "<p>Kamizelka</p>",
        opis_rozmiary: { "80": "<p>80</p>", "92": "<p>ROZMIAR 92 warkocze</p>", "98": "<p>98</p>" },
        poprawki: { opisRozmiary: { "92": "<p>poprawka 92</p>" } },
        hue: 340,
        ukryty: false,
      },
    ],
    allegro_oferty: [
      { oferta_id: "1", produkt_id: "al-m-kam", rozmiar: "80" },
      { oferta_id: "2", produkt_id: "al-m-kam", rozmiar: "92" },
      { oferta_id: "3", produkt_id: "al-m-kam", rozmiar: "98" },
    ],
    ustawienia: [],
  };
});

const N = { produkt: "al-m-kam", rozmiary: ["92"], nazwa: "Kamizelka sweterkowa w warkocze dla dziewczynki", kolor: "różowy", zdjecia: [Z("warkocz1")] };

describe("rozdzielanie pomieszanych produktów", () => {
  it("odłącza rozmiar do nowego produktu i przepina ofertę Allegro", async () => {
    const w = await odlaczRozmiary(sb, N);
    expect(w).toMatchObject({ ok: true, nowyId: idOdlaczonego(N) });
    const zrodlo = baza.produkty.find((p) => p.id === "al-m-kam")!;
    const nowy = baza.produkty.find((p) => p.id === w.nowyId)!;
    expect(zrodlo.rozmiary).toEqual(["80", "98"]);
    expect(zrodlo.stan_rozmiary).toEqual({ "80": 1, "98": 1 });
    expect(zrodlo.stan).toBe(2);
    expect(Object.keys(zrodlo.opis_rozmiary)).toEqual(["80", "98"]);
    expect(zrodlo.zdjecia).toEqual([Z("babelki1"), Z("babelki2")]);
    expect(zrodlo.poprawki.opisRozmiary).toBeNull();
    expect(nowy).toMatchObject({ rozmiary: ["92"], stan: 1, stan_rozmiary: { "92": 1 }, zdjecie: Z("warkocz1"), kolor: "różowy", cena: 25 });
    expect(nowy.opis_html).toContain("warkocze");
    expect(nowy.poprawki).toEqual({ nazwa: N.nazwa, kolor: "różowy" });
    expect(baza.allegro_oferty.map((o) => o.produkt_id)).toEqual(["al-m-kam", w.nowyId, "al-m-kam"]);
    expect([...(await rozdzieloneId(sb))].sort()).toEqual(["al-m-kam", w.nowyId].sort());
  });

  it("powtórka niczego nie psuje", async () => {
    await odlaczRozmiary(sb, N);
    const drugi = await odlaczRozmiary(sb, N);
    expect(drugi).toMatchObject({ ok: true, juzZrobione: true });
    expect(baza.produkty).toHaveLength(2);
  });

  it("nie odłącza wszystkich rozmiarów ani nieistniejących", async () => {
    expect((await odlaczRozmiary(sb, { ...N, rozmiary: ["80", "92", "98"] })).ok).toBe(false);
    expect((await odlaczRozmiary(sb, { ...N, rozmiary: ["140"] })).ok).toBe(false);
    expect((await odlaczRozmiary(sb, { ...N, produkt: "brak" })).ok).toBe(false);
    expect(baza.produkty).toHaveLength(1);
  });
});
