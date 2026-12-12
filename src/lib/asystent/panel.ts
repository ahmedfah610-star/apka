// Panel „Doradca AI” — podsumowanie rozmów i zamówień z testu A/B (czyste funkcje, testowalne).

export type WiadomoscZapisana = { rola: string; tekst: string; karty?: string[] };
export type WierszRozmowy = {
  id: string;
  utworzono: string;
  urzadzenie: string | null;
  grupa: string | null;
  wiadomosci: WiadomoscZapisana[] | null;
  znaczniki: string[] | null;
  ocena: number | null;
  koszt_usd: number | string | null;
  sprawdzone: boolean | null;
};
export type ZamowienieAB = { razem: number | string | null; klient: { doradca?: { grupa?: string; uzyl?: boolean; rozmowa?: string } } | null };

/** Znaczniki, które wymagają spojrzenia (rozmowa trafia do „Do sprawdzenia”, dopóki nie oznaczysz OK). */
export const DO_SPRAWDZENIA = ["zla-ocena", "cena", "czlowiek", "blad", "nie-znalazl"];

export const OPIS_ZNACZNIKA: Record<string, string> = {
  "zla-ocena": "👎 Zła ocena",
  cena: "Cena ≠ sklep",
  czlowiek: "Sprawa dla człowieka",
  blad: "Błąd",
  "nie-znalazl": "Nie znalazł produktu",
  "nie-na-temat": "Nie na temat",
  zakup: "✓ Zakup",
};

export type PodsumowanieRozmowy = {
  id: string;
  utworzono: string;
  urzadzenie: string | null;
  pytanie: string;
  odpowiedz: string;
  liczba: number;
  znaczniki: string[];
  ocena: number | null;
  sprawdzone: boolean;
  doSprawdzenia: boolean;
  zakup: number | null; // kwota zamówienia złożonego po tej rozmowie
  test: boolean; // rozmowa testowa (Claude / ?doradca=1), nie od klienta
};

// Testy doradcy: skrypty i ?doradca=1 wysyłają grupę „wymuszona” (klienci zawsze mają „z”).
// Dwie rozmowy testowe ze zwykłej przeglądarki (grupa „z”) — rozpoznawane po pierwszym pytaniu.
const PYTANIA_TESTOWE = ["body kocham babcię 68 czerwone", "Chcę zapytać sprzedawcę o termin wysyłki mojego zamówienia"];

/** Czy rozmowa to test, a nie klient. */
export function czyTestowa(r: Pick<WierszRozmowy, "grupa" | "wiadomosci">): boolean {
  if (r.grupa === "wymuszona") return true;
  const pierwsze = (r.wiadomosci ?? []).find((x) => x.rola === "klient")?.tekst.trim() ?? "";
  return PYTANIA_TESTOWE.includes(pierwsze);
}

const krotko = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function podsumujRozmowe(r: WierszRozmowy, zakupy: Map<string, number>): PodsumowanieRozmowy {
  const w = r.wiadomosci ?? [];
  const pierwsze = w.find((x) => x.rola === "klient")?.tekst ?? "";
  const ostatnia = [...w].reverse().find((x) => x.rola === "doradca");
  const zn = r.znaczniki ?? [];
  const zakup = zakupy.get(r.id) ?? null;
  return {
    id: r.id,
    utworzono: r.utworzono,
    urzadzenie: r.urzadzenie,
    pytanie: krotko(pierwsze, 140),
    odpowiedz: krotko((ostatnia?.tekst ?? "").replace(/\*\*/g, "").replace(/\s+/g, " "), 160) + (ostatnia?.karty?.length ? ` [+${ostatnia.karty.length} produkty]` : ""),
    liczba: w.filter((x) => x.rola === "klient").length,
    znaczniki: zakup !== null ? [...zn, "zakup"] : zn,
    ocena: r.ocena,
    sprawdzone: !!r.sprawdzone,
    doSprawdzenia: !r.sprawdzone && zn.some((z) => DO_SPRAWDZENIA.includes(z)),
    zakup,
    test: czyTestowa(r),
  };
}

export function zakupyPoRozmowach(zamowienia: ZamowienieAB[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const z of zamowienia) {
    const id = z.klient?.doradca?.rozmowa;
    if (id) m.set(id, (m.get(id) ?? 0) + (Number(z.razem) || 0));
  }
  return m;
}

export type Statystyki = {
  rozmowy: number;
  pytania: number;
  zakupy: { liczba: number; kwota: number };
  doSprawdzenia: number;
  oceny: { dobre: number; zle: number };
  kosztUsd: number;
  urzadzenia: { telefon: number; komputer: number };
  ab: Record<"z" | "bez", { zamowienia: number; kwota: number }> & { zDoradca: { zamowienia: number; kwota: number } };
};

export function statystyki(rozmowy: WierszRozmowy[], zamowienia: ZamowienieAB[]): Statystyki {
  const zakupy = zakupyPoRozmowach(zamowienia);
  const ids = new Set(rozmowy.map((r) => r.id));
  const s: Statystyki = {
    rozmowy: rozmowy.length,
    pytania: 0,
    zakupy: { liczba: 0, kwota: 0 },
    doSprawdzenia: 0,
    oceny: { dobre: 0, zle: 0 },
    kosztUsd: 0,
    urzadzenia: { telefon: 0, komputer: 0 },
    ab: { z: { zamowienia: 0, kwota: 0 }, bez: { zamowienia: 0, kwota: 0 }, zDoradca: { zamowienia: 0, kwota: 0 } },
  };
  for (const r of rozmowy) {
    const p = podsumujRozmowe(r, zakupy);
    s.pytania += p.liczba;
    if (p.doSprawdzenia) s.doSprawdzenia++;
    if (r.ocena === 1) s.oceny.dobre++;
    if (r.ocena === -1) s.oceny.zle++;
    s.kosztUsd += Number(r.koszt_usd) || 0;
    if (r.urzadzenie === "telefon") s.urzadzenia.telefon++;
    else s.urzadzenia.komputer++;
  }
  for (const [id, kwota] of zakupy) {
    if (!ids.has(id)) continue;
    s.zakupy.liczba++;
    s.zakupy.kwota += kwota;
  }
  for (const z of zamowienia) {
    const d = z.klient?.doradca;
    const kwota = Number(z.razem) || 0;
    if (d?.grupa === "z" || d?.grupa === "bez") {
      s.ab[d.grupa].zamowienia++;
      s.ab[d.grupa].kwota += kwota;
    }
    if (d?.uzyl) {
      s.ab.zDoradca.zamowienia++;
      s.ab.zDoradca.kwota += kwota;
    }
  }
  return s;
}

export type Filtr = "sprawdz" | "wszystkie" | "zakup" | "zle" | "brak" | "poza";
export function pasuje(p: PodsumowanieRozmowy, f: Filtr): boolean {
  if (f === "sprawdz") return p.doSprawdzenia;
  if (f === "zakup") return p.zakup !== null;
  if (f === "zle") return p.ocena === -1;
  if (f === "brak") return p.znaczniki.includes("nie-znalazl");
  if (f === "poza") return p.znaczniki.includes("nie-na-temat");
  return true;
}
