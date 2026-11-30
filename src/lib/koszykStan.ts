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
