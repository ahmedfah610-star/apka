import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { domyslnaPlatnosc, metodaP24, metodyDlaUrzadzenia } from "@/lib/metodyPlatnosci";
import { p24Rejestruj } from "@/lib/przelewy24";

describe("metody płatności w zamówieniu", () => {
  it("kolejność: Apple Pay, Google Pay, BLIK, przelew, karta — portfele tylko tam, gdzie działają", () => {
    expect(metodyDlaUrzadzenia({ apple: true, google: false }).map((m) => m.id)).toEqual(["apple", "blik", "przelew", "karta"]);
    expect(metodyDlaUrzadzenia({ apple: false, google: true }).map((m) => m.id)).toEqual(["google", "blik", "przelew", "karta"]);
    expect(metodyDlaUrzadzenia({ apple: false, google: false }).map((m) => m.id)).toEqual(["blik", "przelew", "karta"]);
  });

  it("domyślnie: Apple Pay na Apple, Google Pay na Androidzie, inaczej BLIK", () => {
    expect(domyslnaPlatnosc({ apple: true, google: false }, false)).toBe("apple");
    expect(domyslnaPlatnosc({ apple: false, google: true }, true)).toBe("google");
    expect(domyslnaPlatnosc({ apple: false, google: true }, false)).toBe("blik");
  });

  it("numery metod Przelewy24; przelew i nieznane = bez metody (lista banków)", () => {
    expect(metodaP24("apple")).toBe(252);
    expect(metodaP24("google")).toBe(264);
    expect(metodaP24("blik")).toBe(154);
    expect(metodaP24("karta")).toBe(241);
    expect(metodaP24("przelew")).toBeUndefined();
    expect(metodaP24("<script>")).toBeUndefined();
    expect(metodaP24(undefined)).toBeUndefined();
  });
});

describe("rejestracja w Przelewy24 z wybraną metodą", () => {
  const ciala: Record<string, unknown>[] = [];
  beforeEach(() => {
    ciala.length = 0;
    vi.stubEnv("P24_MERCHANT_ID", "1");
    vi.stubEnv("P24_CRC", "crc");
    vi.stubEnv("P24_API_KEY", "klucz");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const dane = { sessionId: "s1", amount: 5000, email: "a@b.pl", description: "x", urlReturn: "https://x/r", urlStatus: "https://x/s" };

  it("przekazuje metodę (Apple Pay = 252)", async () => {
    vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
      ciala.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ data: { token: "T" } }), { status: 200 });
    });
    const r = await p24Rejestruj({ ...dane, method: 252 });
    expect(r.ok).toBe(true);
    expect(ciala[0].method).toBe(252);
  });

  it("bez metody (szybki przelew) nie wysyła pola method", async () => {
    vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
      ciala.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ data: { token: "T" } }), { status: 200 });
    });
    await p24Rejestruj(dane);
    expect("method" in ciala[0]).toBe(false);
  });

  it("gdy P24 odrzuci metodę — druga próba bez metody (zwykła lista P24)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
      const b = JSON.parse(init.body);
      ciala.push(b);
      return b.method
        ? new Response(JSON.stringify({ error: "method not available" }), { status: 400 })
        : new Response(JSON.stringify({ data: { token: "T2" } }), { status: 200 });
    });
    const r = await p24Rejestruj({ ...dane, method: 264 });
    expect(r.ok).toBe(true);
    expect(r.url).toContain("/trnRequest/T2");
    expect(ciala.map((b) => b.method)).toEqual([264, undefined]);
  });
});
