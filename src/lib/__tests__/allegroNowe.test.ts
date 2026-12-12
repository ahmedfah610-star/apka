import { describe, expect, it, vi } from "vitest";

// Udawana baza (tylko to, czego używa allegroNowe) i udawane Allegro.
type Wiersz = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const baza: Record<string, Wiersz[]> = { produkty: [], allegro_oferty: [], ustawienia: [] };

function zapytanie(tabela: string) {
  let wiersze = () => baza[tabela];
  const filtry: ((w: Wiersz) => boolean)[] = [];
  const api: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  const wynik = () => wiersze().filter((w) => filtry.every((f) => f(w)));
  api.select = () => api;
  api.like = (k: string, wzor: string) => (filtry.push((w) => String(w[k]).startsWith(wzor.replace("%", ""))), api);
  api.eq = (k: string, v: unknown) => (filtry.push((w) => w[k] === v), api);
  api.order = () => api;
  api.range = async () => ({ data: wynik(), error: null });
  api.maybeSingle = async () => ({ data: wynik()[0] ?? null, error: null });
  api.insert = async (w: Wiersz) => (baza[tabela].push({ ...w }), { error: null });
  api.upsert = async (w: Wiersz, o?: { onConflict: string }) => {
    const k = o?.onConflict ?? (tabela === "ustawienia" ? "klucz" : "id");
    baza[tabela] = baza[tabela].filter((x) => x[k] !== w[k]).concat({ ...w });
    wiersze = () => baza[tabela];
    return { error: null };
  };
  api.update = (zmiany: Wiersz) => ({
    eq: async (k: string, v: unknown) => {
      baza[tabela] = baza[tabela].map((w) => (w[k] === v ? { ...w, ...zmiany } : w));
      return { error: null };
    },
  });
  return api;
}
vi.mock("@/lib/supabase", () => ({ sbService: () => ({ from: zapytanie }) }));

// Kolejne rozmiary jednego produktu mają wspólne zdjęcie (sprzedawca kopiuje ofertę: „wystaw podobną”).
const oferta = (id: string, nazwa: string, rozmiar: string, sztuk: number, opis: string, zdjecie = `https://a.allegroimg.com/original/aa/${nazwa.replace(/\d+/g, "").trim()}.jpg`) => ({
  id,
  name: nazwa,
  sellingMode: { price: { amount: "29.99" } },
  stock: { available: sztuk },
  parameters: [
    { name: "Rozmiar", values: [rozmiar] },
    { name: "Kolor", values: ["niebieski"] },
  ],
  images: [{ url: zdjecie }, { url: `https://a.allegroimg.com/original/aa/${id}.jpg` }],
  description: { sections: [{ items: [{ type: "TEXT", content: `<p>${opis}</p>` }] }] },
});
const OFERTY: Record<string, unknown> = {
  "1001": oferta("1001", "Dres chłopięcy z kapturem 104", "104", 2, "WZROST 104 CM. Dres z kapturem"),
  "1002": oferta("1002", "Dres chłopięcy z kapturem 110", "110", 1, "WZROST 110 CM. Dres z kapturem"),
  "1003": oferta("1003", "Dres chłopięcy z kapturem 116", "116", 3, "WZROST 116 CM. Dres z kapturem"),
};
vi.mock("@/lib/allegroImport", async (orig) => ({
  ...(await orig<typeof import("@/lib/allegroImport")>()),
  szczegoly: async (id: string) => OFERTY[id],
}));
vi.mock("@/lib/allegroStany", () => ({ wszystkieAktywne: async () => [], KLUCZ_RAPORTU: "allegro_stany" }));
// Bez pobierania miniatur w testach: „to samo zdjęcie” tylko przy tym samym pliku.
vi.mock("@/lib/odciskZdjecia", () => ({ wspolneZdjecie: async () => false }));
// „Znów dostępne": zapamiętujemy wywołania zamiast wysyłać maile.
const powiadomienia: { id: string; stareSr: unknown; noweSr: unknown }[] = [];
vi.mock("@/lib/restock", () => ({
  powiadomOOdblokowaniu: async (_sb: unknown, id: string, _n: string, _u: string, _s: unknown, stareSr: unknown, _ns: unknown, noweSr: unknown) => {
    powiadomienia.push({ id, stareSr, noweSr });
  },
}));

describe("pobierz nowe z Allegro", () => {
  it("dodaje nowy produkt, dokłada rozmiar z własnym opisem, nie dubluje", async () => {
    const { pobierzPorcje } = await import("@/lib/allegroNowe");

    // 1) Dwa rozmiary nowego produktu w jednej porcji → jeden produkt, dwa rozmiary.
    const w1 = await pobierzPorcje(["1001", "1002"]);
    expect(w1.map((w) => w.wynik)).toEqual(["dodany", "nowy-rozmiar"]);
    expect(baza.produkty).toHaveLength(1);
    const p = baza.produkty[0];
    expect(p.rozmiary).toEqual(["104", "110"]);
    expect(p.stan_rozmiary).toEqual({ "104": 2, "110": 1 });
    expect(p.opis_rozmiary["110"]).toContain("110 CM");
    expect(p.ukryty).toBe(false);
    expect(baza.allegro_oferty).toHaveLength(2);

    // 2) Ponowne przetworzenie — nic nowego, bez duplikatu.
    const w2 = await pobierzPorcje(["1001", "1002"]);
    expect(w2.map((w) => w.wynik)).toEqual(["jest", "jest"]);
    expect(baza.produkty).toHaveLength(1);

    // 3) Nowy rozmiar ISTNIEJĄCEGO produktu: domyślnie produkt nietknięty, tylko raport.
    const przed = JSON.stringify(baza.produkty[0]);
    const w3 = await pobierzPorcje(["1003"]);
    expect(w3[0].wynik).toBe("brak-rozmiaru");
    expect(JSON.stringify(baza.produkty[0])).toBe(przed);

    // 4) Z zaznaczoną opcją — rozmiar dołożony z własną ilością i opisem.
    const w4 = await pobierzPorcje(["1003"], { dokladajRozmiary: true });
    expect(w4[0].wynik).toBe("nowy-rozmiar");
    expect(baza.produkty[0].rozmiary).toEqual(["104", "110", "116"]);
    expect(baza.produkty[0].opis_rozmiary["116"]).toContain("116 CM");
    // Rozmiar wrócił jako nowa oferta → czekający dostają „znów dostępne".
    const ost = powiadomienia[powiadomienia.length - 1];
    expect(ost.id).toBe(baza.produkty[0].id);
    expect(ost.stareSr).toEqual({ "104": 2, "110": 1 });
    expect(ost.noweSr).toEqual({ "104": 2, "110": 1, "116": 3 });
  });

  it("kolejne rozmiary nowości z następnej porcji trafiają do tego samego nowego produktu", async () => {
    baza.produkty = [];
    baza.allegro_oferty = [];
    const { pobierzPorcje } = await import("@/lib/allegroNowe");
    const p1 = await pobierzPorcje(["1001"]);
    expect(p1[0].wynik).toBe("dodany");
    const p2 = await pobierzPorcje(["1002"], { noweProdukty: [p1[0].produkt!] });
    expect(p2[0].wynik).toBe("nowy-rozmiar");
    expect(baza.produkty).toHaveLength(1);
    expect(baza.produkty[0].rozmiary).toEqual(["104", "110"]);
  });

  it("kategoria nowego produktu liczona z pełnej listy rozmiarów", async () => {
    baza.produkty = [];
    baza.allegro_oferty = [];
    OFERTY["2001"] = oferta("2001", "Sweterek dla dziewczynki ciepły 80", "80", 1, "WZROST 80 CM. Sweterek");
    OFERTY["2002"] = oferta("2002", "Sweterek dla dziewczynki ciepły 104", "104", 1, "WZROST 104 CM. Sweterek");
    const { pobierzPorcje } = await import("@/lib/allegroNowe");
    await pobierzPorcje(["2001", "2002"]);
    expect(baza.produkty).toHaveLength(1);
    expect(baza.produkty[0].rozmiary).toEqual(["80", "104"]);
    expect(baza.produkty[0].kategoria).toBe("dziewczynki");
  });

  it("ten sam tytuł, kolor i cena, ale inne zdjęcia → do sprawdzenia, bez doklejania", async () => {
    baza.produkty = [];
    baza.allegro_oferty = [];
    baza.ustawienia = [];
    OFERTY["3001"] = oferta("3001", "Kamizelka sweterkowa 80", "80", 1, "Kamizelka", "https://a.allegroimg.com/original/aa/babelki.jpg");
    OFERTY["3002"] = oferta("3002", "Kamizelka sweterkowa 92", "92", 1, "Kamizelka", "https://a.allegroimg.com/original/aa/warkocze.jpg");
    const { pobierzPorcje, decyzjaInny, decyzjaTenSam } = await import("@/lib/allegroNowe");
    const w = await pobierzPorcje(["3001", "3002"]);
    expect(w.map((x) => x.wynik)).toEqual(["dodany", "do-sprawdzenia"]);
    expect(baza.produkty).toHaveLength(1);
    expect(baza.produkty[0].rozmiary).toEqual(["80"]);
    const kolejka = baza.ustawienia.find((u) => u.klucz === "allegro_do_sprawdzenia")!.wartosc.wpisy;
    expect(kolejka).toHaveLength(1);
    expect(kolejka[0]).toMatchObject({ oferta: "3002", rozmiar: "92", kandydaci: [baza.produkty[0].id] });

    // Decyzja „inny produkt”: osobny produkt, zapamiętany jako rozdzielony, kolejka pusta.
    const d = await decyzjaInny("3002");
    expect(d.ok).toBe(true);
    expect(baza.produkty).toHaveLength(2);
    expect(baza.produkty.find((p) => p.id === d.produkt)!.rozmiary).toEqual(["92"]);
    expect(baza.allegro_oferty.find((o) => o.oferta_id === "3002")!.produkt_id).toBe(d.produkt);
    expect(baza.ustawienia.find((u) => u.klucz === "allegro_do_sprawdzenia")!.wartosc.wpisy).toHaveLength(0);
    expect(baza.ustawienia.find((u) => u.klucz === "rozdzielone_produkty")!.wartosc.ids).toContain(d.produkt);

    // Decyzja „ten sam produkt” (np. błędnie oznaczona): dołącza rozmiar do wskazanego produktu.
    OFERTY["3003"] = oferta("3003", "Kamizelka sweterkowa 98", "98", 2, "Kamizelka", "https://a.allegroimg.com/original/aa/inne.jpg");
    const t = await decyzjaTenSam("3003", baza.produkty[0].id);
    expect(t.ok).toBe(true);
    expect(baza.produkty[0].rozmiary).toEqual(["80", "98"]);
    expect(baza.produkty[0].stan_rozmiary["98"]).toBe(2);
  });
});
