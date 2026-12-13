import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/odciskZdjecia", async (orig) => ({ ...(await orig<typeof import("@/lib/odciskZdjecia")>()), odcisk: async (u: string) => (u.includes("x1") || u.includes("x2") ? "0".repeat(64) : null) }));
const { indeksZdjec, tenSamProdukt, luznaNazwa } = await import("@/lib/tenSamProdukt");

const Z = (f: string) => `https://a.allegroimg.com/original/aa/${f}`;
const produkty = [
  { id: "moro", nazwa: "Spodnie dresowe dla chłopca moro Wygodne do żłobka", kolor: "szary (gołębi)", zdjecia: [Z("m1"), Z("m2")] },
  { id: "inne", nazwa: "Bluza dla chłopca", kolor: "szary (gołębi)", zdjecia: [Z("x1")] },
];

describe("nowa oferta = istniejący produkt (bez dubla)", () => {
  it("ten sam kolor i plik zdjęcia głównego — nawet przy kropce w nazwie i innej cenie", async () => {
    const i = indeksZdjec(produkty);
    expect(await tenSamProdukt({ nazwa: "Spodnie dresowe dla chłopca moro. Wygodne do żłobka 92", kolor: "szary (gołębi)", zdjecia: [Z("m1")] }, i)).toBe("moro");
  });
  it("inny kolor albo inne zdjęcie — nowy produkt", async () => {
    const i = indeksZdjec(produkty);
    expect(await tenSamProdukt({ nazwa: "x", kolor: "czarny", zdjecia: [Z("m1")] }, i)).toBeNull();
    expect(await tenSamProdukt({ nazwa: "Spodnie dresowe dla chłopca moro", kolor: "szary (gołębi)", zdjecia: [Z("zupelnie-inne")] }, i)).toBeNull();
  });
  it("to samo zdjęcie wgrane ponownie — tylko przy tej samej nazwie i kolorze", async () => {
    const i = indeksZdjec(produkty);
    expect(await tenSamProdukt({ nazwa: "Bluza dla chłopca!", kolor: "szary (gołębi)", zdjecia: [Z("x2")] }, i)).toBe("inne");
    expect(await tenSamProdukt({ nazwa: "Kurtka", kolor: "szary (gołębi)", zdjecia: [Z("x2")] }, i)).toBeNull();
    expect(luznaNazwa("Spodnie moro. Wygodne 92")).toBe(luznaNazwa("spodnie MORO wygodne"));
  });
});
