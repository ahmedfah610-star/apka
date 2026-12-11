import { describe, expect, it, vi } from "vitest";

// „Pobierz opis z Allegro”: tylko opis (główny + rozmiary) z powiązanych ofert, poprawki opisu
// dla pobranych rozmiarów znikają, reszta (zdjęcia, stany, ceny, poprawki nazwy) bez zmian.
vi.mock("@/lib/allegroImport", () => ({
  szczegoly: async (id: string) => {
    if (id === "zla") throw new Error("404");
    return { id };
  },
  mapujOferte: (o: { id: string }) => {
    const r = { o62: "62", o68: "68" }[o.id] ?? null;
    return { rozmiar: r, wiersz: { opis: `nowy ${r}`, opis_html: `<p>NOWY ${r}</p>` } };
  },
}));

const { polaczOpisy, pobierzOpisZAllegro } = await import("@/lib/allegroOpis");

function bazaZ(oferty: { oferta_id: string; rozmiar: string | null }[], produkt: Record<string, unknown>) {
  const zapis: Record<string, unknown>[] = [];
  const sb = {
    from: (t: string) => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.limit = async () => ({ data: t === "allegro_oferty" ? oferty : null, error: null });
      q.maybeSingle = async () => ({ data: produkt, error: null });
      q.update = (z: Record<string, unknown>) => {
        zapis.push(z);
        return { eq: async () => ({ error: null }) };
      };
      return q;
    },
  };
  return { sb, zapis };
}

describe("pobieranie opisu z Allegro", () => {
  it("opis główny z najmniejszego rozmiaru, opisy rozmiarów podmienione, inne rozmiary zostają", () => {
    const { zmiany, rozmiary, glowny } = polaczOpisy(
      { opis_rozmiary: { "62": "stary62", "68": "stary68", "74": "stary74" }, poprawki: null },
      [
        { rozmiar: "68", opis: "n68", html: "<p>68</p>" },
        { rozmiar: "62", opis: "n62", html: "<p>62</p>" },
      ],
    );
    expect(rozmiary).toEqual(["62", "68"]);
    expect(glowny).toBe(true);
    expect(zmiany).toEqual({ opis_html: "<p>62</p>", opis: "n62", opis_rozmiary: { "62": "<p>62</p>", "68": "<p>68</p>", "74": "stary74" } });
    expect(zmiany).not.toHaveProperty("zdjecia");
    expect(zmiany).not.toHaveProperty("stan_rozmiary");
  });

  it("poprawki opisu z panelu dla pobranych rozmiarów znikają; poprawki nazwy i innych rozmiarów zostają", () => {
    const { zmiany } = polaczOpisy(
      { poprawki: { nazwa: "Moja nazwa", opisHtml: "<p>panel</p>", opisRozmiary: { "62": "<p>panel62</p>", "80": "<p>panel80</p>" } } },
      [{ rozmiar: "62", opis: "n", html: "<p>62</p>" }],
    );
    expect(zmiany.poprawki).toEqual({ nazwa: "Moja nazwa", opisRozmiary: { "80": "<p>panel80</p>" } });
  });

  it("produkt bez rozmiarów: jeden opis; puste opisy z Allegro niczego nie kasują", () => {
    expect(polaczOpisy({}, [{ rozmiar: null, opis: "t", html: "<p>x</p>" }]).zmiany).toEqual({ opis_html: "<p>x</p>", opis: "t" });
    expect(polaczOpisy({ opis_rozmiary: { "62": "a" } }, [{ rozmiar: "62", opis: null, html: " " }]).zmiany).toEqual({});
  });

  it("całość: pobiera każdą powiązaną ofertę, zapisuje tylko kolumny opisu, zgłasza nieudane oferty", async () => {
    const { sb, zapis } = bazaZ(
      [{ oferta_id: "o62", rozmiar: "62" }, { oferta_id: "o68", rozmiar: "68" }, { oferta_id: "zla", rozmiar: "74" }],
      { opis_rozmiary: { "74": "stary74" }, poprawki: null },
    );
    const w = await pobierzOpisZAllegro(sb, "al-m-x");
    expect(w).toEqual({ ok: true, oferty: 2, rozmiary: ["62", "68"], glowny: true, bledy: ["zla"] });
    expect(Object.keys(zapis[0]).sort()).toEqual(["opis", "opis_html", "opis_rozmiary"]);
    expect(zapis[0].opis_rozmiary).toEqual({ "62": "<p>NOWY 62</p>", "68": "<p>NOWY 68</p>", "74": "stary74" });
  });

  it("produkt bez powiązanych ofert — czytelny błąd, nic nie zapisuje", async () => {
    const { sb, zapis } = bazaZ([], {});
    const w = await pobierzOpisZAllegro(sb, "al-m-x");
    expect(w.ok).toBe(false);
    expect(zapis).toHaveLength(0);
  });
});
