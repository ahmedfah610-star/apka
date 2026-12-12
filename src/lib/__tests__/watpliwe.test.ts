import { describe, expect, it, vi } from "vitest";

// „To samo zdjęcie wgrane ponownie” sprawdzamy osobno — tu tylko pliki (bez sieci).
const odcisk = vi.hoisted(() => ({ wynik: false }));
vi.mock("@/lib/odciskZdjecia", () => ({ wspolneZdjecie: async () => odcisk.wynik }));
const { grupyZdjec, pewneDopasowanie } = await import("@/lib/watpliwe");

const A = (f: string) => `https://a.allegroimg.com/original/aa/${f}`;
const img = (f: string) => `<p>opis</p><img src="${A(f).replace("/original/", "/s720/")}" />`;
const produkt = { zdjecia: [A("babelki1"), A("babelki2")], opis_html: img("babelki-opis"), opis_rozmiary: { "80": img("babelki-80") } };

describe("wątpliwe dopasowania ofert", () => {
  it("wspólne zdjęcie z opisu = pewne (nawet w innym rozmiarze miniatury)", async () => {
    expect(await pewneDopasowanie({ zdjecia: [A("x")], opis_html: img("babelki-80") }, produkt)).toBe(true);
  });
  it("galeria skopiowana, ale zdjęcie w opisie inne = wątpliwe (kamizelka w warkocze)", async () => {
    expect(await pewneDopasowanie({ zdjecia: [A("babelki1")], opis_html: img("warkocze") }, produkt)).toBe(false);
  });
  it("bez zdjęć w opisie liczą się 2 pierwsze zdjęcia galerii (kolaże dalej nie)", async () => {
    expect(await pewneDopasowanie({ zdjecia: [A("babelki2"), A("y")] }, produkt)).toBe(true);
    expect(await pewneDopasowanie({ zdjecia: [A("y"), A("z"), A("babelki1")] }, produkt)).toBe(false);
  });
  it("to samo zdjęcie wgrane ponownie (odcisk) = pewne", async () => {
    odcisk.wynik = true;
    expect(await pewneDopasowanie({ zdjecia: [A("nowy-plik")] }, produkt)).toBe(true);
    odcisk.wynik = false;
  });
  it("grupuje rozmiary po wspólnych zdjęciach w opisach", () => {
    const g = grupyZdjec({ "80": img("a"), "98": img("a") + img("b"), "92": img("c"), "104": "<p>bez zdjęć</p>" });
    expect(g.map((x) => x.rozmiary)).toEqual([["80", "98"], ["92"]]);
  });
});
