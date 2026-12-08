import { describe, expect, it } from "vitest";
import type { Produkt } from "@/data/produkty";
import { podobneGdyBrak, pasujeFraza, trafnoscFrazy, wyszukaj } from "@/lib/filtrowanie";

// Wyszukiwarka: „kardigan" = sweter rozpinany, słowa po „pod" nie decydują, czym jest produkt,
// odmiany „chrzest/chrztu", a przy braku wyników — podobne rzeczy zamiast pustej strony.
const P = (id: string, nazwa: string, o: Partial<Produkt> = {}): Produkt =>
  ({ id, nazwa, cena: 50, kategoria: "dorosli", wiek: "dorosli", wiekLabel: "dorośli", hue: 0, stan: 2, ...o }) as Produkt;

const KATALOG = [
  P("sw1", "Sweter męski rozpinany półgolf klasyczny fason"),
  P("sw2", "Męski Sweter Rozpinany na Zamku Ocieplany Futerkiem"),
  P("bl1", "Rozpinana bluza męska z kapturem ciepła"),
  P("go1", "Golf męski cienki miękki sweter klasyczny pod marynarkę kurtkę", { opis: "Idealny pod kurtkę i marynarkę." }),
  P("ch1", "Ubranko do chrztu wizytowe dla chłopca wyprawka prezent", { kategoria: "niemowleta" }),
  P("bo1", "Body niemowlęce długi rękaw", { kategoria: "niemowleta" }),
];
const ids = (q: string) => wyszukaj(KATALOG, q).lista.map((p) => p.id);

describe("wyszukiwarka — poprawki", () => {
  it("„kardigan” znajduje swetry rozpinane, ale nie bluzę rozpinaną", () => {
    expect(ids("kardigan")).toEqual(["sw1", "sw2"]);
    expect(ids("kardigany męskie")).toEqual(["sw1", "sw2"]);
  });

  it("„kurtka” nie pokazuje golfa „pod marynarkę kurtkę” (ani po nazwie, ani po opisie)", () => {
    expect(ids("kurtka")).toEqual([]);
    expect(ids("marynarka")).toEqual([]);
    expect(pasujeFraza(KATALOG[3], "golf")).toBe(true); // reszta nazwy działa jak dotąd
    expect(trafnoscFrazy(KATALOG[3], "golf męski")).toBeGreaterThan(0);
  });

  it("„chrzest”, „na chrzest”, „chrzciny” znajdują ubranka do chrztu", () => {
    for (const q of ["chrzest", "na chrzest", "chrzciny", "chrztu"]) expect(ids(q)).toEqual(["ch1"]);
  });

  it("przy braku wyników: podobne rzeczy dla rajstop, kurtek, kombinezonów; zwykła literówka — bez podpowiedzi", () => {
    expect(podobneGdyBrak("rajstopy 104")).toEqual(["legginsy", "getry", "skarpetki"]);
    expect(podobneGdyBrak("kurtka zimowa")).toEqual(["kamizelka", "ocieplany", "polar"]);
    expect(podobneGdyBrak("Kombinezon")).toEqual(["ocieplany", "pajacyk", "kamizelka"]);
    expect(podobneGdyBrak("xyzw")).toBeNull();
  });

  it("dotychczasowe wyszukiwania bez zmian", () => {
    expect(ids("body")).toEqual(["bo1"]);
    expect(ids("sweter")).toEqual(["sw1", "sw2", "go1"]);
  });
});
