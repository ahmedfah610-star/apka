import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/duble", () => ({ ofertyNaAllegro: async () => ({}) }));
const { wybierzCene } = await import("@/lib/cenaAllegro");

describe("cena z Allegro", () => {
  it("jedna cena; różne — ta, którą ma najwięcej ofert; remis — wyższa; brak — null", () => {
    expect(wybierzCene([55, 55, 55])).toBe(55);
    expect(wybierzCene([49.99, 55, 55])).toBe(55);
    expect(wybierzCene([49.99, 49.99, 55])).toBe(49.99);
    expect(wybierzCene([49.99, 55])).toBe(55);
    expect(wybierzCene([0, NaN])).toBeNull();
  });
});
