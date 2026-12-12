import { describe, expect, it } from "vitest";
import { linkiProduktow } from "@/lib/linkiProduktow";

describe("linki do produktów", () => {
  it("pełny adres sklepu z nazwą i kolorem (z poprawek panelu), kolejność jak podana", async () => {
    const wiersze = [
      { id: "al-m-b2", nazwa: "Spodnie dresowe london", kolor: "czarny", rozmiary: ["92", "86"], stan: 2, ukryty: false, poprawki: { kolor: "szary" } },
      { id: "al-m-a1", nazwa: "Spodnie dresowe london", kolor: "niebieski", rozmiary: ["86"], stan: 1, ukryty: false, poprawki: null },
    ];
    const sb = { from: () => ({ select: () => ({ in: async () => ({ data: wiersze }) }) }) };
    const l = await linkiProduktow(sb, ["al-m-a1", "al-m-b2", "al-m-brak"]);
    expect(l.map((x) => x.id)).toEqual(["al-m-a1", "al-m-b2"]);
    expect(l[1]).toMatchObject({ kolor: "szary", rozmiary: ["86", "92"] });
    expect(l[1].url).toMatch(/^https:\/\/bobas-shopping\.pl\/produkty\/spodnie-dresowe-london-szary-al-m-b2$/);
  });
});
