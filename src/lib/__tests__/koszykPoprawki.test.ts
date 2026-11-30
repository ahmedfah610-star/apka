import { afterEach, describe, expect, it, vi } from "vitest";
import type { Produkt } from "@/data/produkty";
import { dopasujDoStanu, dostepneSztuki, wKoszyku } from "@/lib/koszykStan";
import { ocenaPropozycji, propozycjeDoDarmowej } from "@/lib/dobierz";
import { odbierzKupione, odejmijKupione, zapamietajKoszykDoOplaty } from "@/lib/koszykPoZakupie";

const P = (id: string, o: Partial<Produkt> = {}): Produkt =>
  ({ id, nazwa: id, cena: 30, kategoria: "niemowleta", wiek: "0-2", wiekLabel: "0-2 lata", hue: 0, stan: 3, ...o }) as Produkt;

describe("koszyk a stan magazynu (1 szt. w rozmiarze)", () => {
  const komplet = P("komplet", { rozmiary: ["62", "68"], stanRozmiary: { "62": 1, "68": 0 }, stan: 1 });
  const katalog = new Map([[komplet.id, komplet]]);

  it("liczy dostępne sztuki rozmiaru i to, co już jest w koszyku", () => {
    expect(dostepneSztuki(komplet, "62")).toBe(1);
    expect(dostepneSztuki(komplet, "68")).toBe(0);
    expect(dostepneSztuki(P("bez"), undefined)).toBe(3);
    expect(wKoszyku([{ id: "komplet", rozmiar: "62", ilosc: 1 }], "komplet", "62")).toBe(1);
    expect(wKoszyku([{ id: "komplet", rozmiar: "62", ilosc: 1 }], "komplet", "68")).toBe(0);
  });

  it("podwójne kliknięcie (2 szt. przy 1 na stanie) → koszyk zmniejsza do 1 zamiast blokować zamówienie", () => {
    const { pozycje, zmniejszone } = dopasujDoStanu([{ id: "komplet", rozmiar: "62", ilosc: 2 }], katalog);
    expect(pozycje).toEqual([{ id: "komplet", rozmiar: "62", ilosc: 1 }]);
    expect(zmniejszone).toBe(1);
  });

  it("wyprzedany rozmiar zostaje widoczny (klient sam usuwa), zgodne ilości bez zmian", () => {
    const wejscie = [{ id: "komplet", rozmiar: "68", ilosc: 1 }, { id: "komplet", rozmiar: "62", ilosc: 1 }];
    const { pozycje, zmniejszone } = dopasujDoStanu(wejscie, katalog);
    expect(pozycje).toBe(wejscie);
    expect(zmniejszone).toBe(0);
  });
});

describe("dobierz do darmowej dostawy", () => {
  const foto = (n: number) => Array.from({ length: n }, (_, i) => `https://x/${i}.jpg`);
  const wKoszyku = P("body", { cena: 40, rozmiary: ["62", "68"], stanRozmiary: { "62": 2, "68": 1 }, model: "body", zdjecia: foto(3) });
  const koszyk = [{ poz: { id: "body", rozmiar: "62" }, produkt: wKoszyku }];
  const katalog = [
    wKoszyku,
    P("czapka", { cena: 15, rozmiary: ["62"], stanRozmiary: { "62": 1 }, zdjecia: foto(1) }), // tania, 1 zdjęcie
    P("spioch", { cena: 115, rozmiary: ["62"], stanRozmiary: { "62": 2 }, zdjecia: foto(2) }), // droga, słaba galeria
    P("komplet-a", { cena: 112, rozmiary: ["62", "68"], stanRozmiary: { "62": 1, "68": 1 }, model: "komplet", zdjecia: foto(5) }), // droga + galeria
    P("komplet-b", { cena: 112, rozmiary: ["62"], stanRozmiary: { "62": 1 }, model: "komplet", zdjecia: foto(5) }), // drugi kolor tego samego modelu
    P("komplet-c", { cena: 112, nazwa: "komplet-a", rozmiary: ["62"], stanRozmiary: { "62": 1 }, zdjecia: foto(5) }), // ta sama nazwa, osobna oferta
    P("tania-galeria", { cena: 20, rozmiary: ["62"], stanRozmiary: { "62": 3 }, zdjecia: foto(6) }),
    P("srednia-1foto", { cena: 90, rozmiary: ["62"], stanRozmiary: { "62": 3 }, zdjecia: foto(1) }),
    P("al-m-wmepdp", { cena: 130, rozmiary: ["62"], stanRozmiary: { "62": 1 }, zdjecia: foto(8) }), // wyłączony z reklam (koszt bez sprzedaży)
    P("tylko-74", { cena: 120, rozmiary: ["74"], stanRozmiary: { "74": 3 }, zdjecia: foto(8) }), // nie ma rozmiaru z koszyka
    P("wyprzedane-62", { cena: 125, rozmiary: ["62"], stanRozmiary: { "62": 0 }, zdjecia: foto(8) }),
    P("body-inny-kolor", { cena: 110, rozmiary: ["62"], stanRozmiary: { "62": 1 }, model: "body", zdjecia: foto(8) }), // ten sam model co w koszyku
    P("sweter", { cena: 130, kategoria: "dorosli", rozmiary: ["L"], stanRozmiary: { L: 1 }, zdjecia: foto(8) }), // inny dział
    P("ukryte", { cena: 111, rozmiary: ["62"], stanRozmiary: { "62": 1 }, ukryty: true, zdjecia: foto(8) }),
  ];

  it("tylko droższe (co najmniej środkowa cena w dziale), najpierw z porządną galerią; zawsze rozmiar z koszyka", () => {
    const l = propozycjeDoDarmowej(katalog, koszyk, 110);
    expect(l.map((x) => [x.produkt.id, x.rozmiar])).toEqual([
      ["komplet-a", "62"], // 112 zł, 5 zdjęć
      ["spioch", "62"], // 115 zł, ale 2 zdjęcia — niżej
    ]);
  });

  it("tańsze tylko awaryjnie, gdy droższych w tym rozmiarze jest mniej niż 2 — wtedy najpierw z lepszą galerią", () => {
    const bezDrogich = katalog.filter((p) => !["spioch", "komplet-a", "komplet-b", "komplet-c"].includes(p.id));
    const l = propozycjeDoDarmowej(bezDrogich, koszyk, 110);
    expect(l.map((x) => x.produkt.id)).toEqual(["tania-galeria", "srednia-1foto", "czapka"]);
  });

  it("ręcznie wybrane zdjęcie reklamowe i pełna galeria podnoszą ocenę", () => {
    const p = P("x", { cena: 50, zdjecia: foto(6) });
    expect(ocenaPropozycji(p, true) - ocenaPropozycji(p, false)).toBe(20);
    expect(ocenaPropozycji(p, false)).toBeGreaterThan(ocenaPropozycji(P("y", { cena: 50, zdjecia: foto(1) }), false));
  });

  it("nic, gdy próg osiągnięty albo koszyk pusty", () => {
    expect(propozycjeDoDarmowej(katalog, koszyk, 0)).toEqual([]);
    expect(propozycjeDoDarmowej(katalog, [], 50)).toEqual([]);
  });
});

describe("koszyk po opłaceniu", () => {
  const pamiec = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => pamiec.get(k) ?? null,
    setItem: (k: string, v: string) => void pamiec.set(k, v),
    removeItem: (k: string) => void pamiec.delete(k),
  });
  afterEach(() => pamiec.clear());

  it("zdejmuje tylko kupione sztuki — rzeczy dodane później zostają", () => {
    const koszyk = [
      { id: "a", rozmiar: "62", ilosc: 1 },
      { id: "b", ilosc: 2 },
      { id: "c", rozmiar: "74", ilosc: 1 }, // dodane po zamówieniu
    ];
    expect(odejmijKupione(koszyk, [{ id: "a", rozmiar: "62", ilosc: 1 }, { id: "b", ilosc: 1 }])).toEqual([
      { id: "b", ilosc: 1 },
      { id: "c", rozmiar: "74", ilosc: 1 },
    ]);
  });

  it("zapis dotyczy jednego zamówienia: inne id nic nie czyści, właściwe — raz", () => {
    zapamietajKoszykDoOplaty("zam-1", [{ id: "a", rozmiar: "62", ilosc: 1 }]);
    expect(odbierzKupione("zam-2")).toBeNull(); // np. „Kup teraz” w międzyczasie
    expect(odbierzKupione("zam-1")).toEqual([{ id: "a", rozmiar: "62", ilosc: 1 }]);
    expect(odbierzKupione("zam-1")).toBeNull(); // odświeżenie strony nie czyści drugi raz
  });
});
