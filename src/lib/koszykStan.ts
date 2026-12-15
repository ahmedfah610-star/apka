import type { Produkt } from "@/data/produkty";

// Ilość w koszyku a stan magazynu. Większość produktów ma 1 szt. w rozmiarze — podwójne kliknięcie
// „Dodaj do koszyka” dawało 2 szt. i koszyk blokował przejście do zamówienia. Teraz:
// strona produktu nie dodaje ponad stan, a koszyk sam zmniejsza ilość do tego, co jest na stanie.

type Pozycja = { id: string; rozmiar?: string; ilosc: number };

/** Ile sztuk jest na stanie dla rozmiaru (null = brak danych o stanie). */
export function dostepneSztuki(p: Pick<Produkt, "stan" | "stanRozmiary">, rozmiar?: string): number | null {
  if (rozmiar && p.stanRozmiary) return p.stanRozmiary[rozmiar] ?? 0;
  return typeof p.stan === "number" ? p.stan : null;
}

/** Ile sztuk tego produktu w tym rozmiarze jest już w koszyku. */
export function wKoszyku(pozycje: Pozycja[], id: string, rozmiar?: string): number {
  return pozycje.filter((p) => p.id === id && (p.rozmiar ?? "") === (rozmiar ?? "")).reduce((s, p) => s + p.ilosc, 0);
}

/**
 * Ilości ponad stan zmniejsza do stanu (min. 1 szt.). Wyprzedane (0 szt.) zostają bez zmian —
 * koszyk pokazuje je jako „Wyprzedane — usuń z koszyka”, żeby klient wiedział, co zniknęło.
 */
export function dopasujDoStanu<T extends Pozycja>(pozycje: T[], katalog: Map<string, Produkt>): { pozycje: T[]; zmniejszone: number } {
  let zmniejszone = 0;
  const wynik = pozycje.map((poz) => {
    const p = katalog.get(poz.id);
    const d = p ? dostepneSztuki(p, poz.rozmiar) : null;
    if (d === null || d <= 0 || poz.ilosc <= d) return poz;
    zmniejszone++;
    return { ...poz, ilosc: d };
  });
  return { pozycje: zmniejszone ? wynik : pozycje, zmniejszone };
}

/**
 * Zmiana rozmiaru pozycji w koszyku (pozycja zostaje na swoim miejscu). Gdy nowy rozmiar już jest
 * w koszyku — łączymy ilości. Ilość nie przekracza `maks` (stan nowego rozmiaru), minimum 1 szt.
 */
export function zmienRozmiarPozycji<T extends Pozycja>(pozycje: T[], id: string, stary: string | undefined, nowy: string, maks: number | null = null): T[] {
  const ten = (p: Pozycja, r?: string) => p.id === id && (p.rozmiar ?? "") === (r ?? "");
  const zrodlo = pozycje.find((p) => ten(p, stary));
  if (!zrodlo || (stary ?? "") === nowy) return pozycje;
  const cel = pozycje.find((p) => ten(p, nowy));
  const przytnij = (n: number) => (maks !== null && maks > 0 ? Math.min(n, maks) : n);
  if (cel) {
    return pozycje.filter((p) => !ten(p, stary)).map((p) => (ten(p, nowy) ? { ...p, ilosc: przytnij(p.ilosc + zrodlo.ilosc) } : p));
  }
  return pozycje.map((p) => (ten(p, stary) ? { ...p, rozmiar: nowy, ilosc: przytnij(p.ilosc) } : p));
}
