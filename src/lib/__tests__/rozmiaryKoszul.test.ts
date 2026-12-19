import { describe, expect, it } from "vitest";
import { porownajRozmiary, rozmiarKoszuli } from "@/lib/rozmiary";
import { mapujOferte } from "@/lib/allegroImport";
import { zgodnoscRozmiaru } from "@/lib/doKompletu";

const oferta = (kolnierz: string | null, litera: string | null) => ({
  id: "1",
  name: "Elegancka koszula męska biała długi rękaw klasyczny krój",
  sellingMode: { price: { amount: "69.99" } },
  stock: { available: 2 },
  images: [],
  parameters: [
    ...(litera ? [{ name: "Rozmiar", values: [litera] }] : []),
    ...(kolnierz ? [{ name: "Rozmiar kołnierzyka", values: [kolnierz] }] : []),
    { name: "Rodzaj kołnierzyka", values: ["kołnierzyk"] },
  ],
});

describe("rozmiary koszul według kołnierzyka", () => {
  it("kołnierzyk 41 + litera L/XL → „41/42 (L/XL)”", () => {
    expect(rozmiarKoszuli("41", "L/XL")).toBe("41/42 (L/XL)");
    expect(rozmiarKoszuli(38, "S")).toBe("38/39 (S)");
    expect(rozmiarKoszuli("45", null)).toBe("45/46");
    expect(rozmiarKoszuli("abc", "S")).toBeNull();
    expect(rozmiarKoszuli("46", "3XL")).toBe("46/47 (3XL)");
    expect(rozmiarKoszuli("45", "2XL/3XL")).toBe("45/46 (2XL/3XL)");
    expect(rozmiarKoszuli("41", "41")).toBe("41/42");
  });

  it("import: oferta koszuli dostaje rozmiar kołnierzyka, zwykła oferta — jak dotąd", () => {
    expect(mapujOferte(oferta("40", "L")).rozmiar).toBe("40/41 (L)");
    expect(mapujOferte(oferta("41", "L/XL")).rozmiar).toBe("41/42 (L/XL)");
    expect(mapujOferte(oferta(null, "XL")).rozmiar).toBe("XL");
  });

  it("dwa kołnierzyki z tą samą literą to dwa różne rozmiary", () => {
    expect(mapujOferte(oferta("40", "L")).rozmiar).not.toBe(mapujOferte(oferta("41", "L")).rozmiar);
  });

  it("kolejność: od najmniejszego kołnierzyka", () => {
    const r = ["42/43 (XL)", "38/39 (S)", "46/47 (3XL)", "40/41 (L)"].sort(porownajRozmiary);
    expect(r).toEqual(["38/39 (S)", "40/41 (L)", "42/43 (XL)", "46/47 (3XL)"]);
  });

  it("do kompletu: koszula „40/41 (L)” pasuje do swetra L", () => {
    expect(zgodnoscRozmiaru("40/41 (L)", "L")).toBe(2);
    expect(zgodnoscRozmiaru("41/42 (L/XL)", "XL")).toBe(1);
  });
});
