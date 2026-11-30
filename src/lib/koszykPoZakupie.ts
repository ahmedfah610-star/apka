// Po opłaconym zamówieniu z koszyka zdejmujemy z koszyka to, co zostało kupione.
// Zapis powstaje tuż przed przejściem do Przelewy24 (tylko zamówienie z koszyka — „Kup teraz”
// koszyka nie dotyka), a koszyk czyści strona powrotu, gdy serwer potwierdzi wpłatę.
// Gdy klient wróci bez płacenia, koszyk zostaje — może spróbować jeszcze raz.

type Pozycja = { id: string; rozmiar?: string; ilosc: number };
type Zapis = { zamowienie: string; pozycje: Pozycja[]; czas: number };

const KLUCZ = "bobas-koszyk-do-oplaty";
const WAZNOSC_MS = 7 * 24 * 3600 * 1000;

export function zapamietajKoszykDoOplaty(zamowienie: string, pozycje: Pozycja[]): void {
  try {
    const z: Zapis = { zamowienie, pozycje: pozycje.map(({ id, rozmiar, ilosc }) => ({ id, rozmiar, ilosc })), czas: Date.now() };
    localStorage.setItem(KLUCZ, JSON.stringify(z));
  } catch {
    /* ignoruj — najwyżej koszyk zostanie i klient usunie go sam */
  }
}

/** Pozycje kupione w tym zamówieniu (i usunięcie zapisu) — null, gdy zapis dotyczy innego zamówienia. */
export function odbierzKupione(zamowienie: string): Pozycja[] | null {
  try {
    const z = JSON.parse(localStorage.getItem(KLUCZ) || "null") as Zapis | null;
    if (!z || Date.now() - z.czas > WAZNOSC_MS) {
      if (z) localStorage.removeItem(KLUCZ);
      return null;
    }
    if (z.zamowienie !== zamowienie) return null;
    localStorage.removeItem(KLUCZ);
    return Array.isArray(z.pozycje) ? z.pozycje : null;
  } catch {
    return null;
  }
}

/** Koszyk bez kupionych sztuk (dodane później albo w większej ilości zostają). */
export function odejmijKupione<T extends Pozycja>(koszyk: T[], kupione: Pozycja[]): T[] {
  const ile = new Map<string, number>();
  for (const k of kupione) ile.set(`${k.id}|${k.rozmiar ?? ""}`, (ile.get(`${k.id}|${k.rozmiar ?? ""}`) ?? 0) + k.ilosc);
  return koszyk
    .map((p) => {
      const klucz = `${p.id}|${p.rozmiar ?? ""}`;
      const k = ile.get(klucz) ?? 0;
      if (!k) return p;
      ile.set(klucz, Math.max(0, k - p.ilosc));
      return { ...p, ilosc: p.ilosc - k };
    })
    .filter((p) => p.ilosc > 0);
}
