import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NAZWY_DOKUMENTOW } from "@/lib/faktura";

// Sklep nie jest czynnym podatnikiem VAT (zwolnienie podmiotowe): faktury bez VAT, ceny nie „zawierają VAT”.
const pliki = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? (f === "__tests__" ? [] : pliki(p)) : /\.tsx?$/.test(f) ? [p] : [];
  });

describe("sprzedawca zwolniony z VAT", () => {
  it("nigdzie nie piszemy „Faktura VAT”, „cena brutto” ani że ceny zawierają VAT", () => {
    const zle = pliki("src").filter((p) => /Faktura VAT|Kwota brutto|cenami brutto|zawierają podatek VAT/.test(readFileSync(p, "utf8")));
    expect(zle).toEqual([]);
  });
  it("dokument w panelu i mailu to „Faktura”; regulamin i formularz mówią o fakturze bez VAT", () => {
    expect(NAZWY_DOKUMENTOW.faktura).toBe("Faktura");
    expect(readFileSync("src/app/regulamin/page.tsx", "utf8")).toMatch(/nie jest czynnym podatnikiem VAT/);
    expect(readFileSync("src/components/FormularzFaktury.tsx", "utf8")).toMatch(/faktury bez VAT/);
  });
});
