import { describe, expect, it } from "vitest";
import type { Produkt } from "@/data/produkty";
import { czescStroju, kandydaciDoKompletu, kompletDoKoszyka, propozycjeDoKompletu, szukanaDla, zgodnoscRozmiaru } from "@/lib/doKompletu";

const prod = (id: string, nazwa: string, rozmiary: string[], stanRozmiary?: Record<string, number>, extra: Partial<Produkt> = {}): Produkt => ({
  id,
  nazwa,
  cena: 49.99,
  kategoria: "dorosli",
  wiek: "dorosli" as Produkt["wiek"],
  wiekLabel: "Dorośli",
  rozmiary,
  stanRozmiary: stanRozmiary ?? Object.fromEntries(rozmiary.map((r) => [r, 1])),
  stan: Object.values(stanRozmiary ?? Object.fromEntries(rozmiary.map((r) => [r, 1]))).reduce((a, b) => a + b, 0),
  hue: 0,
  ...extra,
});

const sweter = prod("s1", "Sweter męski cienki półgolf z zamkiem", ["M", "L", "XL"]);
const bluza = prod("b1", "Rozpinana bluza męska z kapturem ciepła", ["M/L", "L/XL"]);
const cienkie = prod("d1", "Spodnie Dresowe Cienkie męskie wygodne sportowe", ["M/L", "L/XL", "XL/XXL"], { "M/L": 0, "L/XL": 2, "XL/XXL": 1 });
const bojowki = prod("d2", "Spodnie Dresowe męskie lekko ocieplane bojówki", ["M/L", "L", "XL"]);
const ocieplane = prod("d3", "Spodnie Dresowe ocieplane męskie", ["3XL", "4XL"]);
const zero = prod("d4", "Spodnie Dresowe męskie zero", ["L"], { L: 0 });
const dzieciece = prod("k1", "Spodnie dresowe dla chłopca", ["L"], undefined, { kategoria: "chlopcy" });
const katalog = [sweter, bluza, cienkie, bojowki, ocieplane, zero, dzieciece];

describe("do kompletu", () => {
  it("rozpoznaje górę i dół", () => {
    expect(czescStroju(sweter)).toBe("gora");
    expect(czescStroju(bluza)).toBe("gora");
    expect(czescStroju(cienkie)).toBe("dol");
    expect(czescStroju({ nazwa: "Czapka zimowa" })).toBeNull();
  });

  it("porównuje rozmiary pojedyncze i łączone", () => {
    expect(zgodnoscRozmiaru("L", "L")).toBe(2);
    expect(zgodnoscRozmiaru("L", "L/XL")).toBe(1);
    expect(zgodnoscRozmiaru("XXL", "XL/2XL")).toBe(1);
    expect(zgodnoscRozmiaru("3xl", "3XL")).toBe(2);
    expect(zgodnoscRozmiaru("M", "L/XL")).toBe(0);
  });

  it("do swetra proponuje tylko męskie spodnie na stanie, w pasującym rozmiarze", () => {
    const k = kandydaciDoKompletu(sweter, katalog);
    expect(k.map((x) => x.id).sort()).toEqual(["d1", "d2", "d3"]);
    const p = propozycjeDoKompletu(k, "L");
    expect(p.map((x) => [x.produkt.id, x.rozmiar])).toEqual([
      ["d2", "L"],
      ["d1", "L/XL"],
    ]);
  });

  it("M/L u spodni wyprzedane → przy swetrze M nie proponuje cienkich", () => {
    const p = propozycjeDoKompletu(kandydaciDoKompletu(sweter, katalog), "M");
    expect(p.map((x) => x.produkt.id)).toEqual(["d2"]);
  });

  it("do spodni proponuje górę", () => {
    const p = propozycjeDoKompletu(kandydaciDoKompletu(cienkie, katalog), "L/XL");
    expect(p.map((x) => x.produkt.id).sort()).toEqual(["b1", "s1"]);
  });

  it("produkty dziecięce nie dostają propozycji", () => {
    expect(kandydaciDoKompletu(dzieciece, katalog)).toEqual([]);
  });

  it("koszyk: góra bez spodni → spodnie; obie części → nic", () => {
    const tylkoGora = kompletDoKoszyka(katalog, [{ poz: { id: "s1", rozmiar: "XL" }, produkt: sweter }]);
    expect(tylkoGora?.szukana).toBe("dol");
    expect(tylkoGora?.propozycje.map((x) => x.produkt.id)).toEqual(["d2", "d1"]);
    expect(
      kompletDoKoszyka(katalog, [
        { poz: { id: "s1", rozmiar: "XL" }, produkt: sweter },
        { poz: { id: "d2", rozmiar: "XL" }, produkt: bojowki },
      ]),
    ).toBeNull();
  });
});

describe("do kompletu: elegancka koszula", () => {
  const koszula = prod("ko", "Elegancka koszula męska biała długi rękaw", ["M", "L", "XL"]);
  const golf = prod("g1", "Golf męski cienki miękki sweter", ["M", "L", "XL"]);
  const kat2 = [...katalog, koszula, golf];
  it("do koszuli proponuje swetry (nie spodnie dresowe)", () => {
    expect(szukanaDla(koszula)).toBe("sweter");
    expect(kandydaciDoKompletu(koszula, kat2).map((x) => x.id).sort()).toEqual(["g1", "s1"]);
  });
  it("do spodni nie proponuje eleganckiej koszuli", () => {
    expect(kandydaciDoKompletu(cienkie, kat2).map((x) => x.id)).not.toContain("ko");
  });
  it("koszyk: sama koszula → swetry; koszula + sweter → spodnie (jak przy swetrze)", () => {
    expect(kompletDoKoszyka(kat2, [{ poz: { id: "ko", rozmiar: "L" }, produkt: koszula }])?.szukana).toBe("sweter");
    expect(kompletDoKoszyka(kat2, [{ poz: { id: "ko", rozmiar: "L" }, produkt: koszula }, { poz: { id: "s1", rozmiar: "L" }, produkt: sweter }])?.szukana).toBe("dol");
  });
});
