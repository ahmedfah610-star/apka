// Szacowany termin dostawy — liczony w dniach roboczych od teraz.
// Zasada sklepu: zamówienie nadajemy tego samego albo następnego dnia roboczego. Klientowi pokazujemy
// bezpiecznie 2–3 dni robocze od zamówienia (przewoźnik zwykle doręcza w 1 dzień — mamy zapas).
// (W weekend: nadanie w poniedziałek lub wtorek.)

const DNI_TYG = ["niedz.", "pon.", "wt.", "śr.", "czw.", "pt.", "sob."];
const MIES = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

function jestRoboczy(d: Date): boolean {
  const dz = d.getDay();
  return dz !== 0 && dz !== 6; // pomijamy sob. i niedz.
}

/** Dodaje N dni roboczych do daty (pomija weekendy). */
export function dniRoboczePo(od: Date, ile: number): Date {
  const d = new Date(od);
  let dodane = 0;
  while (dodane < ile) {
    d.setDate(d.getDate() + 1);
    if (jestRoboczy(d)) dodane++;
  }
  return d;
}

const fmt = (d: Date) => `${d.getDate()} ${MIES[d.getMonth()]}`;
const dzien = (d: Date) => DNI_TYG[d.getDay()];

/**
 * Szacowany przedział dostawy. Najwcześniej: nadanie dziś (albo w najbliższy dzień roboczy, gdy dziś
 * weekend) + `transport` dni. Najpóźniej: nadanie następnego dnia roboczego + `transport` dni.
 */
export function szacowanaDostawa(teraz: Date = new Date(), transport = 2): { odISO: string; doISO: string; tekst: string; od: Date; do: Date } {
  const nadanieOd = jestRoboczy(teraz) ? new Date(teraz) : dniRoboczePo(teraz, 1);
  const nadanieDo = dniRoboczePo(nadanieOd, 1);
  const od = dniRoboczePo(nadanieOd, transport);
  const doD = dniRoboczePo(nadanieDo, transport);
  const tenSamDzien = od.toDateString() === doD.toDateString();
  const tekst = tenSamDzien ? `${dzien(od)}, ${fmt(od)}` : `${dzien(od)}–${dzien(doD)}, ${fmt(od)}–${fmt(doD)}`;
  return { odISO: od.toISOString(), doISO: doD.toISOString(), tekst, od, do: doD };
}

// ── Okazje prezentowe ──────────────────────────────────────────────────────
// „🎁 Zdąży przed Świętami” — pokazujemy tylko, gdy NAJPÓŹNIEJSZA przewidywana dostawa
// jest przed dniem okazji, i tylko w ostatnich tygodniach przed nią.

type Okazja = { miesiac: number; dzien: number; tekst: string; dniPrzed: number };
const OKAZJE: Okazja[] = [
  { miesiac: 12, dzien: 6, tekst: "na Mikołajki", dniPrzed: 14 },
  { miesiac: 12, dzien: 24, tekst: "przed Świętami", dniPrzed: 30 },
  { miesiac: 1, dzien: 21, tekst: "na Dzień Babci i Dziadka", dniPrzed: 21 },
  { miesiac: 2, dzien: 14, tekst: "na Walentynki", dniPrzed: 14 },
  { miesiac: 5, dzien: 26, tekst: "na Dzień Matki", dniPrzed: 14 },
  { miesiac: 6, dzien: 1, tekst: "na Dzień Dziecka", dniPrzed: 14 },
  { miesiac: 6, dzien: 23, tekst: "na Dzień Ojca", dniPrzed: 14 },
];

const DZIEN_MS = 86_400_000;
const pocz = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Najbliższa okazja, na którą paczka zamówiona teraz zdąży (np. „przed Świętami”), albo null. */
export function zdazyNaOkazje(teraz: Date = new Date()): string | null {
  const { do: najpozniej } = szacowanaDostawa(teraz);
  const dzis = pocz(teraz);
  // Najbliższa okazja w swoim oknie (np. 30 dni przed Świętami), na którą paczka zdąży.
  let wynik: { tekst: string; ileDni: number } | null = null;
  for (const o of OKAZJE) {
    // Okazja w tym roku, a gdy już minęła — w przyszłym (np. w grudniu: Dzień Babci w styczniu).
    let data = new Date(dzis.getFullYear(), o.miesiac - 1, o.dzien);
    if (data < dzis) data = new Date(dzis.getFullYear() + 1, o.miesiac - 1, o.dzien);
    const ileDni = Math.round((data.getTime() - dzis.getTime()) / DZIEN_MS);
    if (ileDni > o.dniPrzed || pocz(najpozniej) >= data) continue;
    if (!wynik || ileDni < wynik.ileDni) wynik = { tekst: o.tekst, ileDni };
  }
  return wynik?.tekst ?? null;
}
