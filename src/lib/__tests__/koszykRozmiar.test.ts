import { describe, expect, it } from "vitest";
import { zmienRozmiarPozycji } from "@/lib/koszykStan";

describe("zmiana rozmiaru w koszyku", () => {
  const koszyk = [
    { id: "a", rozmiar: "L", ilosc: 2 },
    { id: "b", rozmiar: "92", ilosc: 1 },
  ];

  it("zmienia rozmiar w miejscu", () => {
    expect(zmienRozmiarPozycji(koszyk, "a", "L", "XL")).toEqual([
      { id: "a", rozmiar: "XL", ilosc: 2 },
      { id: "b", rozmiar: "92", ilosc: 1 },
    ]);
  });

  it("przycina ilość do stanu nowego rozmiaru", () => {
    expect(zmienRozmiarPozycji(koszyk, "a", "L", "XL", 1)[0]).toEqual({ id: "a", rozmiar: "XL", ilosc: 1 });
  });

  it("łączy z pozycją w tym samym rozmiarze (i pilnuje stanu)", () => {
    const k = [...koszyk, { id: "a", rozmiar: "XL", ilosc: 1 }];
    expect(zmienRozmiarPozycji(k, "a", "L", "XL", 2)).toEqual([
      { id: "b", rozmiar: "92", ilosc: 1 },
      { id: "a", rozmiar: "XL", ilosc: 2 },
    ]);
  });

  it("ten sam rozmiar albo brak pozycji — bez zmian", () => {
    expect(zmienRozmiarPozycji(koszyk, "a", "L", "L")).toBe(koszyk);
    expect(zmienRozmiarPozycji(koszyk, "x", "L", "XL")).toBe(koszyk);
  });
});
