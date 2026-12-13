import { describe, expect, it } from "vitest";
import { kluczGrupy, propozycjeKolorow } from "@/lib/kolory";

const K = (id: string, kolor: string, model: string | null = null, nazwa = "Pajacyk dla chłopca elegancki 62") => ({ id, nazwa, kolor, cena: 25, zdjecie: null, rozmiary: ["62"], stan: 1, model });

describe("propozycje łączenia kolorów", () => {
  it("ta sama nazwa (bez rozmiarów) w kilku kolorach, jeszcze nie w jednej rodzinie", () => {
    const p = propozycjeKolorow([K("a", "granatowy"), K("b", "turkusowy", null, "PAJACYK dla chłopca elegancki 68"), K("c", "granatowy", null, "Bluza")], new Set());
    expect(p.map((g) => g.map((k) => k.id).sort())).toEqual([["a", "b"]]);
  });
  it("już połączone — brak propozycji; jeden kolor — brak; odrzucone — nie wraca", () => {
    expect(propozycjeKolorow([K("a", "granatowy", "m1"), K("b", "turkusowy", "m1")], new Set())).toEqual([]);
    expect(propozycjeKolorow([K("a", "granatowy"), K("b", "granatowy")], new Set())).toEqual([]);
    const g = [K("a", "granatowy"), K("b", "turkusowy")];
    expect(propozycjeKolorow(g, new Set([kluczGrupy(g)]))).toEqual([]);
  });
});

describe("propozycje — cena", () => {
  it("ta sama nazwa, ale inna cena — osobno (różne wzory)", () => {
    const a = { ...K("a", "granatowy"), cena: 25 };
    const b = { ...K("b", "turkusowy"), cena: 29.99 };
    expect(propozycjeKolorow([a, b], new Set())).toEqual([]);
  });
});
