import { describe, expect, it } from "vitest";
import { sezonWielkanocny, sezonWiosenny, wielkanoc } from "@/lib/sezon";
import { KOLEKCJE, produktyKolekcji, znajdzKolekcje } from "@/data/kolekcje";
import type { Produkt } from "@/data/produkty";

const p = (id: string, nazwa: string, kategoria = "niemowleta") => ({ id, nazwa, kategoria, cena: 30, stan: 2 }) as unknown as Produkt;

describe("sezon wiosenny i wielkanocny", () => {
  it("liczy datę Wielkanocy", () => {
    expect(wielkanoc(2026)).toEqual([4, 5]);
    expect(wielkanoc(2027)).toEqual([3, 28]);
    expect(wielkanoc(2028)).toEqual([4, 16]);
  });
  it("wiosna marzec–maj, Wielkanoc 5 tygodni przed świętami do poniedziałku", () => {
    expect(sezonWiosenny(new Date("2027-03-01T10:00:00Z"))).toBe(true);
    expect(sezonWiosenny(new Date("2027-06-01T10:00:00Z"))).toBe(false);
    expect(sezonWiosenny(new Date("2026-12-11T10:00:00Z"))).toBe(false);
    expect(sezonWielkanocny(new Date("2027-02-21T10:00:00Z"))).toBe(true);
    expect(sezonWielkanocny(new Date("2027-03-29T10:00:00Z"))).toBe(true);
    expect(sezonWielkanocny(new Date("2027-03-31T10:00:00Z"))).toBe(false);
    expect(sezonWielkanocny(new Date("2027-02-10T10:00:00Z"))).toBe(false);
  });
});

describe("kolekcje wiosenne", () => {
  const katalog = [
    p("a", "Spodnie dresowe dla chłopca Wygodne do żłobka i przedszkola", "chlopcy"),
    p("b", "Komplet niemowlęcy ocieplany polarem"),
    p("c", "Pajacyk dla chłopca elegancki pajacyk czapka"),
    p("d", "Bluzka t shirt dla dziewczynki bawełniana koszulka krótki rękaw", "dziewczynki"),
    p("e", "Sweter męski cienki półgolf z zamkiem lekki klasyczny", "dorosli"),
    p("f", "Sweter męski rozpinany ocieplany polarem", "dorosli"),
    p("g", "Body niemowlęce długi rękaw kocham babcię"),
  ];
  const ids = (slug: string) => produktyKolekcji(katalog, znajdzKolekcje(slug)!).map((x) => x.id).sort();
  it("wiosna bez ocieplanych i bez męskich", () => expect(ids("ubranka-na-wiosne")).toEqual(["a", "c", "d", "g"]));
  it("Wielkanoc: eleganckie i z napisem, bez zwykłych koszulek", () => expect(ids("ubranka-na-wielkanoc")).toEqual(["c", "g"]));
  it("przedszkole", () => expect(ids("ubranka-do-przedszkola")).toEqual(["a"]));
  it("cienkie swetry męskie", () => expect(ids("cienkie-swetry-meskie")).toEqual(["e"]));
  it("slugi są unikalne", () => expect(new Set(KOLEKCJE.map((k) => k.slug)).size).toBe(KOLEKCJE.length));
});
