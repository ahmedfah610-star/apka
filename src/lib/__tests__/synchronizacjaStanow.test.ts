import { describe, expect, it, vi, beforeEach } from "vitest";

// Nocna synchronizacja: stany z ofert, rozmiar bez żadnej oferty → 0, cena z aktywnych ofert (bez obniżek z panelu).
type W = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let baza: Record<string, W[]>;
function q(t: string) {
  const f: ((w: W) => boolean)[] = [];
  const wynik = () => (baza[t] ?? []).filter((w) => f.every((x) => x(w)));
  const api: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  api.select = () => api;
  api.like = () => api;
  api.order = () => api;
  api.eq = (k: string, v: unknown) => (f.push((w) => w[k] === v), api);
  api.in = (k: string, v: unknown[]) => (f.push((w) => v.includes(w[k])), api);
  api.range = async () => ({ data: wynik(), error: null });
  api.maybeSingle = async () => ({ data: wynik()[0] ?? null, error: null });
  api.then = (ok: (r: unknown) => void) => ok({ data: wynik(), error: null });
  api.upsert = async () => ({ error: null });
  api.update = (z: W) => {
    const g: ((w: W) => boolean)[] = [];
    const u: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
    u.eq = (k: string, v: unknown) => (g.push((w) => w[k] === v), u);
    u.in = (k: string, v: unknown[]) => (g.push((w) => v.includes(w[k])), u);
    u.then = (ok: (r: unknown) => void) => {
      baza[t] = baza[t].map((w) => (g.every((x) => x(w)) ? { ...w, ...z } : w));
      ok({ error: null });
    };
    return u;
  };
  return api;
}
vi.mock("@/lib/supabase", () => ({ sbService: () => ({ from: q }) }));
const OFERTY = [
  { id: "o86", name: "Spodnie 86", stock: { available: 1 }, sellingMode: { price: { amount: "27.60" } } },
  { id: "o92", name: "Spodnie 92", stock: { available: 2 }, sellingMode: { price: { amount: "27.60" } } },
  { id: "p62", name: "Body 62", stock: { available: 1 }, sellingMode: { price: { amount: "30.00" } } },
];
vi.mock("@/lib/allegro", () => ({
  aktualnyToken: async () => "t",
  allegroGet: async () => ({ offers: OFERTY, totalCount: OFERTY.length }),
}));
vi.mock("@/lib/rewalidacja", () => ({ odswiezPoZmianieStanu: () => undefined }));
vi.mock("@/lib/restock", () => ({ powiadomOOdblokowaniu: async () => undefined }));
const { synchronizujStany } = await import("@/lib/allegroStany");

beforeEach(() => {
  const teraz = new Date().toISOString();
  baza = {
    produkty: [
      { id: "al-m-sp", nazwa: "Spodnie", rozmiary: ["86", "92", "104"], stan: 3, stan_rozmiary: { "86": 1, "92": 1, "104": 1 }, cena: 25, badge: null },
      { id: "al-m-body", nazwa: "Body", rozmiary: ["62"], stan: 1, stan_rozmiary: { "62": 1 }, cena: 20, badge: "-20%" },
    ],
    allegro_oferty: [
      { oferta_id: "o86", produkt_id: "al-m-sp", rozmiar: "86", nazwa: "", ostatni_stan: null, sprawdzono: teraz },
      { oferta_id: "o92", produkt_id: "al-m-sp", rozmiar: "92", nazwa: "", ostatni_stan: null, sprawdzono: teraz },
      { oferta_id: "p62", produkt_id: "al-m-body", rozmiar: "62", nazwa: "", ostatni_stan: null, sprawdzono: teraz },
    ],
    ustawienia: [],
  };
});

describe("nocna synchronizacja", () => {
  it("stany z ofert, rozmiar bez oferty → 0, cena z Allegro; obniżka z panelu zostaje", async () => {
    const r = await synchronizujStany({ zrodlo: "test" });
    expect(r.ok).toBe(true);
    const sp = baza.produkty.find((p) => p.id === "al-m-sp")!;
    expect(sp.stan_rozmiary).toEqual({ "86": 1, "92": 2, "104": 0 });
    expect(sp.stan).toBe(3);
    expect(sp.cena).toBe(27.6);
    const body = baza.produkty.find((p) => p.id === "al-m-body")!;
    expect(body.cena).toBe(20);
  });
});
