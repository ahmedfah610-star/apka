// Zabezpieczenia doradcy AI: limity długości, czyszczenie historii od klienta, maskowanie danych
// osobowych przed zapisem, wykrywanie cen spoza sklepu i znaczniki do panelu.

export const LIMITY = {
  znakowWiadomosci: 500, // jedna wiadomość klienta
  znakowOdpowiedzi: 2000, // jedna wcześniejsza odpowiedź w historii
  wiadomosciWHistorii: 12, // tyle ostatnich wiadomości trafia do modelu
  pytanWRozmowie: 25, // potem trzeba zacząć nową rozmowę
  naIpNa10Min: 20,
  naIpNaDzien: 80,
  dziennieWSklepie: 3000, // wszystkie wiadomości w sklepie w ciągu doby (bezpiecznik kosztów)
  bajtowZadania: 40_000,
  iteracjiNarzedzi: 5, // zwykła ścieżka: szczegóły → szukanie → karty → odpowiedź (4) + zapas
  maxTokens: 2000,
};

export type Wiadomosc = { rola: "klient" | "doradca"; tekst: string; karty?: string[] };

const KARTA = /^[\w-]{1,80}(\|[\w .,/-]{1,12})?$/;

/** Historia od przeglądarki: tylko znane role, tekst przycięty, ostatnie N; ostatnia musi być od klienta. */
export function oczyscHistorie(wej: unknown): Wiadomosc[] | null {
  if (!Array.isArray(wej)) return null;
  const lista: Wiadomosc[] = [];
  for (const x of wej.slice(-60)) {
    const o = (x ?? {}) as Record<string, unknown>;
    if (o.rola !== "klient" && o.rola !== "doradca") continue;
    const t = typeof o.tekst === "string" ? o.tekst.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim() : "";
    if (!t) continue;
    // Karty pokazane w odpowiedzi doradcy (id|rozmiar) — żeby model wiedział, o czym mówi klient („ten czerwony”).
    const karty = o.rola === "doradca" && Array.isArray(o.karty) ? o.karty.filter((k): k is string => typeof k === "string" && KARTA.test(k)).slice(0, 4) : [];
    lista.push({ rola: o.rola, tekst: t.slice(0, o.rola === "klient" ? LIMITY.znakowWiadomosci : LIMITY.znakowOdpowiedzi), ...(karty.length ? { karty } : {}) });
  }
  if (!lista.length || lista[lista.length - 1].rola !== "klient") return null;
  // Model wymaga naprzemienności i startu od klienta — sklejamy kolejne wiadomości tej samej roli.
  const zlozone: Wiadomosc[] = [];
  for (const w of lista.slice(-LIMITY.wiadomosciWHistorii)) {
    const ost = zlozone[zlozone.length - 1];
    if (ost && ost.rola === w.rola) {
      ost.tekst = `${ost.tekst}\n${w.tekst}`;
      if (w.karty) ost.karty = [...(ost.karty ?? []), ...w.karty].slice(-4);
    } else zlozone.push({ ...w });
  }
  while (zlozone.length && zlozone[0].rola !== "klient") zlozone.shift();
  return zlozone.length ? zlozone : null;
}

/** Ile pytań klient zadał w tej rozmowie (do limitu na rozmowę). */
export const liczbaPytan = (wej: unknown) => (Array.isArray(wej) ? wej.filter((x) => (x as { rola?: string })?.rola === "klient").length : 0);

/** Maskowanie danych osobowych przed zapisem rozmowy (e-mail, telefon, kod pocztowy, numer konta, PESEL). */
export function maskuj(t: string): string {
  return t
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[e-mail]")
    .replace(/\b\d{2}(?:[ -]?\d{4}){6}\b/g, "[nr konta]")
    .replace(/\b\d{11}\b/g, "[numer]")
    .replace(/(?:\+?48[ -]?)?\b\d{3}[ -]?\d{3}[ -]?\d{3}\b/g, "[telefon]")
    .replace(/\b\d{2}-\d{3}\b/g, "[kod pocztowy]");
}

const KWOTA = /(\d{1,5}(?:[.,]\d{1,2})?)\s?(?:zł|zl|PLN)/gi;

/** Kwoty w odpowiedzi, których nie ma w danych sklepu (cena, cena z kodem, dostawa, próg, sumy). */
export function obceKwoty(tekst: string, dozwolone: number[]): number[] {
  const ok = new Set<number>();
  const baza = [...new Set(dozwolone.filter((x) => Number.isFinite(x)).map((x) => Math.round(x * 100)))];
  for (const a of baza) ok.add(a);
  // Sumy dwóch kwot (produkt + dostawa, dwa produkty) też są w porządku.
  for (const a of baza) for (const b of baza) ok.add(a + b);
  const obce: number[] = [];
  for (const m of tekst.matchAll(KWOTA)) {
    const n = Math.round(parseFloat(m[1].replace(",", ".")) * 100);
    if (n === 0) continue;
    if (![...ok].some((x) => Math.abs(x - n) <= 1)) obce.push(n / 100);
  }
  return obce;
}

export const ODPOWIEDZ_POZA_TEMATEM = "Pomagam tylko w zakupach w bobas-shopping";

/** Znaczniki rozmowy do panelu (bez oceny klientki — ta przychodzi osobno). */
export function znaczniki(o: {
  pytanie: string;
  odpowiedz: string;
  bezWynikow: string[];
  obce: number[];
  blad: boolean;
  odmowa: boolean;
}): string[] {
  const z = new Set<string>();
  if (o.blad) z.add("blad");
  if (o.odmowa || o.odpowiedz.includes(ODPOWIEDZ_POZA_TEMATEM)) z.add("nie-na-temat");
  if (o.bezWynikow.length) z.add("nie-znalazl");
  if (o.obce.length) z.add("cena");
  if (/zwrot|reklamac|wymian|zamówieni[ea] (nr|numer)|gdzie (jest )?(moja )?paczk|nie (przysz|dosz)ł|człowiek|konsultant|rozmow[aę] z (kimś|osobą)/i.test(o.pytanie)) z.add("czlowiek");
  return [...z];
}

/** Tekst, gdy model nie zostawił odpowiedzi — nie obiecujemy „nie znalazłem”, tylko prosimy o szczegóły. */
export const ODPOWIEDZ_AWARYJNA = "Pomogę dobrać rozmiar — napisz proszę, ile dziecko ma wzrostu albo miesięcy (a przy odzieży męskiej: jaki rozmiar zwykle nosisz).";

/**
 * Końcowa odpowiedź doradcy. Tekst napisany przed wyszukiwaniem odrzucamy, bo zwykle powtarza się po wynikach —
 * ale gdy model po wynikach nic już nie dopisał (uznał, że odpowiedział), ten tekst JEST odpowiedzią.
 */
export function odpowiedzKoncowa(odpowiedz: string, odrzucone: string[], saKarty: boolean): { tekst: string; doWyslania: string } {
  if (odpowiedz.trim()) return { tekst: odpowiedz, doWyslania: "" };
  const ostatnie = [...odrzucone].reverse().find((t) => t.trim());
  if (ostatnie) return { tekst: ostatnie.trim(), doWyslania: ostatnie.trim() };
  const t = saKarty ? "Oto, co mamy:" : ODPOWIEDZ_AWARYJNA;
  return { tekst: t, doWyslania: t };
}

/**
 * Odpowiedź po wynikach narzędzi + tekst napisany PRZED nimi. Pełna odpowiedź po wynikach wystarcza
 * (tekst sprzed narzędzi zwykle mówi to samo); krótki dopisek (np. samo pytanie) poprzedzamy wcześniejszym tekstem.
 */
export function zlozOdpowiedz(poWynikach: string, przedNarzedziami: string[]): string {
  const wstep = [...przedNarzedziami].reverse().find((t) => t.trim());
  if (!wstep || poWynikach.trim().length >= 100) return poWynikach;
  return `${wstep.trim()}\n\n${poWynikach.trim()}`;
}
