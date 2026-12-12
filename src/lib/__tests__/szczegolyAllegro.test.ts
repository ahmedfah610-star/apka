import { describe, expect, it, vi, beforeEach } from "vitest";

// Szczegóły oferty: tylko /sale/product-offers (stary /sale/offers/{id} Allegro wyłączyło — 403),
// chwilowe błędy ponawiane, a prawdziwy błąd nie jest przykrywany zapasowym zapytaniem.
const wolania: string[] = [];
let odpowiedzi: (() => unknown)[] = [];
vi.mock("@/lib/allegro", async (orig) => ({
  ...(await orig<typeof import("@/lib/allegro")>()),
  allegroGet: async (s: string) => {
    wolania.push(s);
    const f = odpowiedzi.shift();
    if (!f) throw new Error("brak odpowiedzi");
    return f();
  },
}));
vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 1000 });
const { szczegoly } = await import("@/lib/allegroImport");

beforeEach(() => {
  wolania.length = 0;
  odpowiedzi = [];
});

describe("szczegóły oferty z Allegro", () => {
  it("nie woła wyłączonego /sale/offers/{id}; 404 zgłaszany od razu", async () => {
    odpowiedzi = [
      () => {
        throw new Error("Allegro /sale/product-offers/1 → 404: x");
      },
    ];
    await expect(szczegoly("1")).rejects.toThrow("→ 404");
    expect(wolania).toEqual(["/sale/product-offers/1"]);
  });

  it("limit 429 — ponawia i zwraca ofertę", async () => {
    odpowiedzi = [
      () => {
        throw new Error("Allegro /sale/product-offers/2 → 429: x");
      },
      () => ({ id: "2" }),
    ];
    expect(await szczegoly("2")).toEqual({ id: "2" });
    expect(wolania).toEqual(["/sale/product-offers/2", "/sale/product-offers/2"]);
  });
});
