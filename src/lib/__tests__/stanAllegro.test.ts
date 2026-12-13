import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/duble", () => ({ ofertyNaAllegro: async () => ({}) }));
vi.mock("@/lib/powiazanieOfert", () => ({ powiazZAllegro: async () => ({ powiazane: [] }) }));
const { stanyZOfert } = await import("@/lib/stanAllegro");

const o = (rozmiar: string, status: string, sztuk: number | null, blad?: string) => ({ oferta: "1", rozmiar, status, sztuk, cena: 1, ...(blad ? { blad } : {}) });

describe("stan z Allegro", () => {
  it("aktywna → ilość, zakończona → 0, błąd → rozmiar bez zmian, kilka ofert → większa", () => {
    const { sr, sprawdzone } = stanyZOfert({ XL: 1, XXL: 3, M: 2 }, [o("XL", "ENDED", 1), o("XXL", "ACTIVE", 1), o("XXL", "ACTIVE", 2), o("M", "błąd", null, "429"), o("3XL", "ACTIVE", 4)]);
    expect(sr).toEqual({ XL: 0, XXL: 2, M: 2, "3XL": 4 });
    expect(sprawdzone).toEqual(["XL", "XXL", "3XL"]);
  });
  it("rozmiar bez żadnej oferty → 0 (stary stan); przy błędzie odczytu — bez zmian", () => {
    expect(stanyZOfert({ "92": 1, "98": 1 }, [o("98", "ACTIVE", 1)])).toMatchObject({ sr: { "92": 0, "98": 1 }, bezOferty: ["92"] });
    expect(stanyZOfert({ "92": 1, "98": 1 }, [o("98", "ACTIVE", 1), o("86", "błąd", null, "429")]).sr["92"]).toBe(1);
  });
});
