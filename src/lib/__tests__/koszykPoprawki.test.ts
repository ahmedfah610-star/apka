import { afterEach, describe, expect, it, vi } from "vitest";
import type { Produkt } from "@/data/produkty";
import { dopasujDoStanu, dostepneSztuki, wKoszyku } from "@/lib/koszykStan";
import { propozycjeDoDarmowej } from "@/lib/dobierz";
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
  const wKoszyku = P("body", { cena: 40, rozmiary: ["62", "68"], stanRozmiary: { "62": 2, "68": 1 }, model: "body" });
  const koszyk = [{ poz: { id: "body", rozmiar: "62" }, produkt: wKoszyku }];
  const katalog = [
    wKoszyku,
    P("czapka", { cena: 15, rozmiary: ["62"], stanRozmiary: { "62": 1 } }),
    P("spioch", { cena: 115, rozmiary: ["62"], stanRozmiary: { "62": 2 } }),
    P("komplet-a", { cena: 112, rozmiary: ["62", "68"], stanRozmiary: { "62": 1, "68": 1 }, model: "komplet" }),
    P("komplet-b", { cena: 112, rozmiary: ["62"], stanRozmiary: { "62": 1 }, model: "komplet" }), // drugi kolor tego samego modelu
    P("komplet-c", { cena: 112, nazwa: "komplet-a", rozmiary: ["62"], stanRozmiary: { "62": 1 } }), // ta sama nazwa, osobna oferta
    P("tylko-74", { cena: 120, rozmiary: ["74"], stanRozmiary: { "74": 3 } }), // nie ma rozmiaru z koszyka
    P("wyprzedane-62", { cena: 125, rozmiary: ["62"], stanRozmiary: { "62": 0 } }),
    P("body-inny-kolor", { cena: 110, rozmiary: ["62"], stanRozmiary: { "62": 1 }, model: "body" }), // ten sam model co w koszyku
    P("sweter", { cena: 130, kategoria: "dorosli", rozmiary: ["L"], stanRozmiary: { L: 1 } }), // inny dział
    P("ukryte", { cena: 111, rozmiary: ["62"], stanRozmiary: { "62": 1 }, ukryty: true }),
  ];

  it("najpierw najtańsze, które same domykają próg; rozmiar z koszyka; jeden kolor z modelu", () => {
    const l = propozycjeDoDarmowej(katalog, koszyk, 110);
    expect(l.map((x) => [x.produkt.id, x.rozmiar])).toEqual([
      ["komplet-a", "62"],
      ["spioch", "62"],
      ["czapka", "62"],
    ]);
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
