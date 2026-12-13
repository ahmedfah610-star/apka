import { describe, expect, it } from "vitest";
import { taSamaNazwa } from "@/lib/powiazanieOfert";

describe("szukanie ofert produktu na Allegro", () => {
  it("ta sama nazwa bez rozmiarów i wielkości liter; inna rzecz — nie", () => {
    expect(taSamaNazwa("SPODNIE DRESOWE dla chłopca Wygodne do żłobka i przedszkola 92", "Spodnie dresowe dla chłopca Wygodne do żłobka i przedszkola")).toBe(true);
    expect(taSamaNazwa("Bluza dla chłopca z kapturem 92", "Spodnie dresowe dla chłopca Wygodne do żłobka i przedszkola")).toBe(false);
    expect(taSamaNazwa("", "")).toBe(false);
  });
});
