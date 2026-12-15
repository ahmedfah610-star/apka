import { describe, expect, it } from "vitest";
import type { Produkt } from "@/data/produkty";
import { KOLEKCJE, kolekcjaMeska, produktyKolekcji, znajdzKolekcje } from "@/data/kolekcje";

const p = (id: string, nazwa: string, kategoria: Produkt["kategoria"] = "dorosli"): Produkt =>
  ({ id, nazwa, cena: 39.99, kategoria, wiek: "dorosli", wiekLabel: "", hue: 0, stan: 1 }) as unknown as Produkt;

const katalog = [
  p("k1", "Bluza męska młodzieżowa biała z kapturem kangur"),
  p("r1", "Rozpinana bluza męska z kapturem ciepła"),
  p("s1", "Bluza sportowa męska z długim rękawem nadruk bez kaptura ciepła"),
  p("c1", "Bluza męska młodzieżowa bez kaptura Baseball College ciepła"),
  p("sw", "Sweter męski cienki półgolf z zamkiem"),
  p("sp", "Spodnie Dresowe Cienkie męskie wygodne sportowe"),
  p("dz", "Bluza dla chłopca z kapturem", "chlopcy"),
];
const ids = (slug: string) => produktyKolekcji(katalog, znajdzKolekcje(slug)!).map((x) => x.id).sort();

describe("bluzy męskie — kolekcje SEO", () => {
  it("dzielą bluzy na z kapturem / bez kaptura / młodzieżowe, bez ubranek dziecięcych", () => {
    expect(ids("bluzy-meskie")).toEqual(["c1", "k1", "r1", "s1"]);
    expect(ids("bluzy-meskie-z-kapturem")).toEqual(["k1", "r1"]);
    expect(ids("bluzy-meskie-bez-kaptura")).toEqual(["c1", "s1"]);
    expect(ids("bluzy-mlodziezowe-meskie")).toEqual(["c1", "k1"]);
  });

  it("podkolekcje wskazują na istniejące strony, slugi są unikalne", () => {
    const slugi = KOLEKCJE.map((k) => k.slug);
    expect(new Set(slugi).size).toBe(slugi.length);
    for (const k of KOLEKCJE) for (const s of k.podkolekcje ?? []) expect(slugi).toContain(s);
  });

  it("okruszki: bluza → Bluzy męskie, sweter → Swetry męskie, spodnie → Spodnie dresowe", () => {
    expect(kolekcjaMeska(katalog[0])?.slug).toBe("bluzy-meskie");
    expect(kolekcjaMeska(katalog[4])?.slug).toBe("swetry-meskie");
    expect(kolekcjaMeska(katalog[5])?.slug).toBe("spodnie-dresowe-meskie");
    expect(kolekcjaMeska(katalog[6])).toBeUndefined();
  });

  it("opisy bluz nie obiecują rozmiarów, których nie ma (7XL)", () => {
    for (const slug of ["bluzy-meskie", "bluzy-meskie-z-kapturem", "bluzy-meskie-bez-kaptura", "bluzy-mlodziezowe-meskie"]) {
      const k = znajdzKolekcje(slug)!;
      expect(`${k.tytul} ${k.opis} ${k.krotko} ${k.wstep}`).not.toMatch(/7XL/);
      expect(k.opis.replace("{odCeny}", "39,99 zł").length).toBeLessThanOrEqual(160);
    }
  });
});
