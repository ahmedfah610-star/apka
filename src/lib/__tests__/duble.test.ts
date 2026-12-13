import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/allegroImport", async (orig) => ({ ...(await orig<typeof import("@/lib/allegroImport")>()), szczegoly: async () => ({}) }));
vi.mock("@/lib/odciskZdjecia", async (orig) => ({ ...(await orig<typeof import("@/lib/odciskZdjecia")>()), odcisk: async () => null }));

const { grupujDuble, polaczProdukty, scalDuble } = await import("@/lib/duble");

const Z = (f: string) => `https://a.allegroimg.com/original/aa/${f}`;
const P = (id: string, o: Partial<{ nazwa: string; kolor: string; cena: number; rozmiary: string[]; zdj: string; stan: number }>) => ({
  id,
  nazwa: o.nazwa ?? "Spodnie dresowe dla chłopca Wygodne do żłobka",
  kolor: o.kolor ?? "żółty",
  cena: o.cena ?? 25,
  rozmiary: o.rozmiary ?? ["86", "92"],
  zdjecie: Z(o.zdj ?? "a"),
  zdjecia: [Z(o.zdj ?? "a"), Z(`${id}-2`)],
  stan: o.stan ?? 1,
});

describe("duble", () => {
  it("ten sam kolor + ten sam plik zdjęcia głównego = dubel (nawet inna cena); inny kolor albo inne zdjęcie — nie", () => {
    const g = grupujDuble(
      [P("a", { cena: 25, stan: 3 }), P("b", { cena: 27.6, rozmiary: ["98", "104"] }), P("c", { kolor: "czarny" }), P("d", { zdj: "inne" })],
      new Map(),
    );
    expect(g.map((x) => x.map((p) => p.id))).toEqual([["a", "b"]]); // większy stan pierwszy
  });

  it("to samo zdjęcie wgrane ponownie (prawie ten sam odcisk) przy tej samej nazwie i kolorze", () => {
    const h = "0".repeat(64);
    const g = grupujDuble([P("a", { zdj: "x1" }), P("b", { zdj: "x2" }), P("c", { zdj: "x3", nazwa: "Inna rzecz" })], new Map([[Z("x1"), h], [Z("x2"), "1".repeat(3) + h.slice(3)], [Z("x3"), h]]));
    expect(g.map((x) => x.map((p) => p.id).sort())).toEqual([["a", "b"]]);
  });

  it("scalenie: rozmiary razem, stan rozmiaru większy, opisy brakujących rozmiarów z dubla", () => {
    const z = polaczProdukty(
      { rozmiary: ["86", "92"], stan_rozmiary: { "86": 1, "92": 0 }, opis_rozmiary: { "86": "o86" }, stan: 1 },
      [{ rozmiary: ["92", "98"], stan_rozmiary: { "92": 2, "98": 1 }, opis_rozmiary: { "92": "d92", "98": "d98" } }],
    );
    expect(z).toEqual({ rozmiary: ["86", "92", "98"], stan_rozmiary: { "86": 1, "92": 2, "98": 1 }, stan: 4, opis_rozmiary: { "86": "o86", "92": "d92", "98": "d98" } });
  });

  it("scalDuble: oferty przepięte, dubel ukryty z przekierowaniem, oba zamrożone", async () => {
    const baza: Record<string, any[]> = {
      produkty: [
        { id: "A", rozmiary: ["86"], stan_rozmiary: { "86": 1 }, stan: 1, poprawki: null },
        { id: "B", rozmiary: ["98"], stan_rozmiary: { "98": 2 }, stan: 2, poprawki: { nazwa: "x" } },
      ],
      allegro_oferty: [
        { oferta_id: "1", produkt_id: "A" },
        { oferta_id: "2", produkt_id: "B" },
      ],
      ustawienia: [],
    };
    const sb = {
      from: (t: string) => {
        const f: ((w: any) => boolean)[] = [];
        const q: any = {};
        q.select = () => q;
        q.eq = (k: string, v: unknown) => (f.push((w) => w[k] === v), q);
        q.in = (k: string, v: unknown[]) => (f.push((w) => v.includes(w[k])), q);
        q.maybeSingle = async () => ({ data: baza[t].filter((w) => f.every((x) => x(w)))[0] ?? null });
        q.then = (ok: (r: unknown) => void) => ok({ data: baza[t].filter((w) => f.every((x) => x(w))), error: null });
        q.upsert = async (w: any) => ((baza[t] = baza[t].filter((x) => x.klucz !== w.klucz).concat(w)), { error: null });
        q.update = (z: any) => {
          const u: any = {};
          const g: ((w: any) => boolean)[] = [];
          u.eq = (k: string, v: unknown) => (g.push((w) => w[k] === v), u);
          u.in = (k: string, v: unknown[]) => (g.push((w) => v.includes(w[k])), u);
          u.then = (ok: (r: unknown) => void) => {
            baza[t] = baza[t].map((w) => (g.every((x) => x(w)) ? { ...w, ...z } : w));
            ok({ error: null });
          };
          return u;
        };
        return q;
      },
    };
    expect(await scalDuble(sb, "A", ["B"])).toMatchObject({ ok: true });
    const [a, b] = baza.produkty;
    expect(a).toMatchObject({ rozmiary: ["86", "98"], stan: 3 });
    expect(b).toMatchObject({ ukryty: true, stan: 0, poprawki: { nazwa: "x", scalonyDo: "A" } });
    expect(baza.allegro_oferty.map((o) => o.produkt_id)).toEqual(["A", "A"]);
    expect(baza.ustawienia[0].wartosc.ids).toEqual(["A", "B"]);
  });
});

describe("automatyczne porządkowanie dubli", async () => {
  const { planGrupy } = await import("@/lib/duble");
  const A = (status: string, blad?: string) => ({ oferta: "x", rozmiar: "86", status, sztuk: 1, cena: 25, ...(blad ? { blad } : {}) });
  const p = (id: string, cena: number, stan: number) => ({ id, cena, stan, rozmiary: ["86"] });

  it("bez aktywnej oferty → ukryć; aktywne → scalić (także w innej cenie — cena potem z Allegro)", () => {
    const plan = planGrupy([p("a", 25, 1), p("b", 25, 3), p("c", 27.6, 2), p("d", 25, 5)], {
      a: [A("ACTIVE")],
      b: [A("ACTIVE")],
      c: [A("ACTIVE")],
      d: [A("ENDED")],
    });
    expect(plan).toMatchObject({ glowny: "b", scal: ["c", "a"], nieaktualne: ["d"], zostaja: [] });
    expect(plan.powod).toBeUndefined();
  });

  it("produkt bez powiązanych ofert = nieaktualny; nie udało się sprawdzić = nie ruszamy; brak aktywnych = nic", () => {
    expect(planGrupy([p("a", 25, 1), p("b", 25, 1), p("c", 25, 1)], { a: [A("ACTIVE")], b: [], c: [A("błąd", "429")] })).toMatchObject({
      glowny: "a",
      scal: [],
      nieaktualne: ["b"],
      zostaja: ["c"],
    });
    expect(planGrupy([p("a", 25, 1), p("b", 25, 1)], { a: [A("ENDED")], b: [] })).toMatchObject({ glowny: null, scal: [], nieaktualne: [] });
  });
});
