import { describe, expect, it } from "vitest";
import { zdjeciaOpisuZGalerii } from "@/lib/opis";

// Galeria zastąpiona w panelu własnymi zdjęciami → w opisie te same zdjęcia zamiast starych z Allegro.
const STARE = '<p>Tekst</p>\n<img src="https://a.allegroimg.com/s720/11ca7f/faf5" alt="" loading="lazy" />\n<img src="https://a.allegroimg.com/s720/11ca7f/faf5" alt="" loading="lazy" />';
const SB = (n: number) => `https://abc.supabase.co/storage/v1/object/public/produkty/${n}.png`;

describe("zdjęcia w opisie z galerii", () => {
  it("własna galeria: pierwsze stare zdjęcie → cała nowa galeria (po kolei), kolejne stare znikają, tekst bez zmian", () => {
    const h = zdjeciaOpisuZGalerii(STARE, [SB(1), SB(2), SB(3)])!;
    expect(h).not.toMatch(/allegroimg/);
    expect(h.startsWith("<p>Tekst</p>")).toBe(true);
    expect(h.match(/<img /g)).toHaveLength(3);
    expect(h.indexOf(SB(1))).toBeLessThan(h.indexOf(SB(3)));
  });

  it("adres przez optymalizator (z &amp; w atrybucie)", () => {
    const h = zdjeciaOpisuZGalerii(STARE, [SB(1)], (u) => `https://sklep.pl/_next/image?url=${encodeURIComponent(u)}&w=1080&q=75`)!;
    expect(h).toContain("&amp;w=1080&amp;q=75");
  });

  it("galeria nadal z Allegro (choćby jedno zdjęcie) albo pusta → opis bez zmian", () => {
    expect(zdjeciaOpisuZGalerii(STARE, ["https://a.allegroimg.com/original/x", SB(1)])).toBe(STARE);
    expect(zdjeciaOpisuZGalerii(STARE, [])).toBe(STARE);
    expect(zdjeciaOpisuZGalerii(STARE, [null, " "])).toBe(STARE);
  });

  it("opis bez zdjęć z Allegro — bez zmian; pusty opis — bez zmian", () => {
    expect(zdjeciaOpisuZGalerii("<p>Sam tekst</p>", [SB(1)])).toBe("<p>Sam tekst</p>");
    expect(zdjeciaOpisuZGalerii(null, [SB(1)])).toBeNull();
  });
});
