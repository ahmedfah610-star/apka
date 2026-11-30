import type { Produkt } from "@/data/produkty";
import { kluczWariantu } from "@/lib/warianty";

// „Dobierz do darmowej dostawy” w koszyku: kilka dostępnych produktów z tych samych działów co koszyk,
// w rozmiarze, który klient już wybrał. Najpierw te, które same domykają próg (od najtańszego),
// potem największe kroki w stronę progu. Jeden kolor z modelu, nic z tego, co już jest w koszyku.

export type Propozycja = { produkt: Produkt; rozmiar?: string };
type Pozycja = { id: string; rozmiar?: string };

export function propozycjeDoDarmowej(
  katalog: Produkt[],
  koszyk: { poz: Pozycja; produkt: Produkt }[],
  brakuje: number,
  ile = 4,
): Propozycja[] {
  if (brakuje <= 0 || !koszyk.length) return [];
  const wKoszyku = new Set(koszyk.map((k) => k.produkt.id));
  const modeleWKoszyku = new Set(koszyk.map((k) => kluczWariantu(k.produkt)));
  const dzialy = new Set(koszyk.map((k) => k.produkt.kategoria));
  const rozmiary = koszyk.map((k) => k.poz.rozmiar).filter((r): r is string => !!r);

  const kandydaci: Propozycja[] = [];
  for (const p of katalog) {
    if (p.ukryty || wKoszyku.has(p.id) || !dzialy.has(p.kategoria) || !(p.cena > 0)) continue;
    if (typeof p.stan === "number" && p.stan <= 0) continue;
    if (modeleWKoszyku.has(kluczWariantu(p))) continue;
    if (p.rozmiary?.length) {
      // Rozmiar z koszyka, który jest na stanie; produkty bez pasującego rozmiaru pomijamy.
      const r = rozmiary.find((x) => p.rozmiary!.includes(x) && (p.stanRozmiary ? (p.stanRozmiary[x] ?? 0) > 0 : true));
      if (!r) continue;
      kandydaci.push({ produkt: p, rozmiar: r });
    } else {
      kandydaci.push({ produkt: p });
    }
  }

  const domykaja = kandydaci.filter((k) => k.produkt.cena >= brakuje).sort((a, b) => a.produkt.cena - b.produkt.cena);
  const kroki = kandydaci.filter((k) => k.produkt.cena < brakuje).sort((a, b) => b.produkt.cena - a.produkt.cena);

  const wynik: Propozycja[] = [];
  // Ten sam model w innym kolorze bywa osobną ofertą (inny model w danych, ta sama nazwa) — po nazwie też.
  const nazwa = (p: Produkt) => p.nazwa.toLowerCase().replace(/\s+/g, " ").trim();
  const nazwyWKoszyku = new Set(koszyk.map((k) => nazwa(k.produkt)));
  const modele = new Set<string>();
  for (const k of [...domykaja, ...kroki]) {
    const m = kluczWariantu(k.produkt);
    const n = nazwa(k.produkt);
    if (modele.has(m) || modele.has(n) || nazwyWKoszyku.has(n)) continue;
    modele.add(m);
    modele.add(n);
    wynik.push(k);
    if (wynik.length >= ile) break;
  }
  return wynik;
}
