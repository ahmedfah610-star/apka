import { odlaczRozmiary, type Odlaczenie, type WynikOdlaczenia } from "@/lib/rozdzielanie";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { wykonajPodzial } from "@/lib/rozdzielAllegro";
import { rozdzieloneId } from "@/lib/rozdzieloneProdukty";
import { linkiProduktow, type LinkProduktu } from "@/lib/linkiProduktow";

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

/** Pomieszane produkty z przeglądu zdjęć (12.12.2026) do rozdzielenia w panelu „Do sprawdzenia”. */
export const ZNALEZIONE_PRZY_PRZEGLADZIE = [
  // T-shirty dziewczęce: różne nadruki (serce, kokarda, LOVE IS SO, gwiazda)
  "al-m-1h1lo73", "al-m-1f7y082", "al-m-7ic9c1", "al-m-1syxpjz", "al-m-ivvtjb", "al-m-e7m13m",
  // Pajacyki: różne wzory/kolory
  "al-m-1r5gdhq", "al-m-1uz550s", "al-m-z675p8", "al-m-hm2n35", "al-m-1b7ujnn",
  // Spodnie, półśpiochy, legginsy (szare + czarne)
  "al-m-124k8hq", "al-m-1b8euqk", "al-m-1kspjfv", "al-m-o5kxvp", "al-m-6o6mrw", "al-m-6tf76m", "al-m-1rp7h6q",
  // Komplety dresowe
  "al-m-1ldhi5t", "al-m-k0elya", "al-m-8yn3zx",
  // Dres 2-cz brązowy (19.12): oferty HOMIES (86/92/98/98) + BAD BEAR (86/92/98) pod jednym produktem
  "al-m-1smbh7i",
  // Męskie: bluza baseball czarna + granatowa, sweter „granatowy” ze zdjęciami szarego
  // (al-m-i49ju7 naprawiony 12.12: wszystkie oferty to morski sweter, czarne zdjęcia były nieaktualne)
  "al-m-1akgkv", "al-m-l4uv8p",
];

/** Rozdzielane automatycznie według danych z Allegro (kolor i zdjęcia każdej oferty) + świeże opisy. */
export const PODZIAL_WEDLUG_ALLEGRO = [
  "al-m-i49ju7", // sweter męski półgolf z zamkiem: czarny i morski pod jednym produktem (kolor „inny”)
  "al-m-gf07k6", // spodnie dresowe „london”: 86 niebiesko-czerwone, 92 szaro-niebieskie (+ kolaż w galerii)
];

export async function wykonajNaprawy(sb: any): Promise<(WynikOdlaczenia & { linki?: LinkProduktu[] })[]> {
  const wyniki: WynikOdlaczenia[] = [];
  for (const n of NAPRAWY) wyniki.push(await odlaczRozmiary(sb, n));
  const zrobione = await rozdzieloneId(sb);
  for (const id of PODZIAL_WEDLUG_ALLEGRO) {
    if (zrobione.has(id)) {
      wyniki.push({ ok: true, produkt: id, juzZrobione: true });
      continue;
    }
    const r = await wykonajPodzial(sb, id);
    wyniki.push({ ok: r.ok, produkt: id, nowyId: r.produkty?.slice(1).join(", "), blad: r.blad });
  }
  if (wyniki.some((w) => w.ok && !w.juzZrobione)) odswiezPoZmianieStanu();
  // Linki do wszystkich produktów z napraw (źródłowe i nowe) — panel pokazuje je pod przyciskiem.
  const ids = wyniki.flatMap((w) => [w.produkt, ...(w.nowyId ? w.nowyId.split(", ") : [])]);
  const linki = await linkiProduktow(sb, ids).catch(() => []);
  return wyniki.map((w) => ({ ...w, linki: linki.filter((l) => l.id === w.produkt || (w.nowyId ?? "").split(", ").includes(l.id)) }));
}
