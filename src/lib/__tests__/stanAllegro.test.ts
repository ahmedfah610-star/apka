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
});
