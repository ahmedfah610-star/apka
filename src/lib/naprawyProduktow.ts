import { odlaczRozmiary, type Odlaczenie, type WynikOdlaczenia } from "@/lib/rozdzielanie";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Pomieszane produkty znalezione przy przeglądzie zdjęć (12.12.2026): pod jednym produktem były
// różne rzeczy (na Allegro ten sam tytuł, kolor i cena). Naprawa jest idempotentna — uruchamia ją
// panel (Allegro → „Napraw pomieszane produkty”) albo codzienny cron, a powtórka nic nie psuje.
const A = (sciezka: string) => `https://a.allegroimg.com/original/${sciezka}`;

export const NAPRAWY: Odlaczenie[] = [
  // Różowa kamizelka z „bąbelkami” (80, 98) + rozmiar 92 to inna kamizelka — w warkocze.
  {
    produkt: "al-m-kqg73g",
    rozmiary: ["92"],
    nazwa: "Kamizelka sweterkowa w warkocze dla dziewczynki",
    kolor: "różowy",
    zdjecia: [A("11b716/bab1e7a74a68b2cf9a3816670c0f")],
  },
  // Biała kamizelka w kwiatki (80?, 92) + 98 to gładka biała z „bąbelkami”, a 110 to sweterek z falbanką.
  {
    produkt: "al-m-okfh0l",
    rozmiary: ["98"],
    nazwa: "Kamizelka sweterkowa z wypukłym wzorem dla dziewczynki",
    kolor: "biały (ecru)",
    zdjecia: [A("11b667/aefade0f4e118c8761761ff70dfd"), A("11b695/4af2455549a7a70005dc775b48f6")],
  },
  {
    produkt: "al-m-okfh0l",
    rozmiary: ["110"],
    nazwa: "Sweterek bez rękawów z falbanką dla dziewczynki",
    kolor: "biały (ecru)",
    zdjecia: [A("11d5c3/0e9b871243febcb3a618c1535145"), A("112dcc/5817db8c476b80781db44c3eaab4")],
  },
];

export async function wykonajNaprawy(sb: any): Promise<WynikOdlaczenia[]> {
  const wyniki: WynikOdlaczenia[] = [];
  for (const n of NAPRAWY) wyniki.push(await odlaczRozmiary(sb, n));
  if (wyniki.some((w) => w.ok && !w.juzZrobione)) odswiezPoZmianieStanu();
  return wyniki;
}
