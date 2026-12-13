import { describe, expect, it } from "vitest";
import { klasaPiksela, ocenKolor, rodzinaKoloru } from "@/lib/kolorZdjecia";

describe("kolor z opisu kontra zdjęcie", () => {
  it("rodzina koloru z opisu", () => {
    expect(rodzinaKoloru("niebieski (granatowy)")).toBe("granatowy");
    expect(rodzinaKoloru("zielony (khaki)")).toBe("khaki");
    expect(rodzinaKoloru("szary (gołębi)")).toBe("szary");
    expect(rodzinaKoloru("wielokolorowy")).toBeNull();
  });
  it("piksele: czarny, szary, granatowy, zielony", () => {
    expect(klasaPiksela(0, 0, 0.1)).toBe("czarny");
    expect(klasaPiksela(0, 0.05, 0.6)).toBe("szary");
    expect(klasaPiksela(225, 0.7, 0.35)).toBe("granatowy");
    expect(klasaPiksela(120, 0.6, 0.6)).toBe("zielony");
  });
  it("zielony w opisie, czarny na zdjęciu → pytanie; zgodny → bez pytania; wielokolorowy → bez pytania", () => {
    expect(ocenKolor("zielony", { czarny: 80, szary: 15, zielony: 5 })).toMatchObject({ pytac: true, naZdjeciu: "czarny" });
    expect(ocenKolor("czarny", { czarny: 80, szary: 15, zielony: 5 }).pytac).toBe(false);
    expect(ocenKolor("wielokolorowy", { czarny: 100 }).pytac).toBe(false);
  });
});
