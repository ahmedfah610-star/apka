// Porządkowanie opisów z Allegro do wyświetlenia w sklepie. Sprzedawca pisał je
// pod Allegro: „ZOBACZ NASZE INNE AUKCJE :)", „Zapraszamy do innych aukcji gdzie
// mamy dostępne inne rozmiary oraz kolory", „KOLORY DOSTĘPNE NA INNYCH AUKCJACH".
// W sklepie nie ma aukcji — takie zdania wprowadzają w błąd. Do tego „�" (emoji
// zepsute przy kopiowaniu). Funkcje czyste, deterministyczne.

// Całe zdanie/nagłówek zawierające „aukcj…" (bez przechodzenia przez tagi HTML),
// razem z końcowym „:)" i kropką.
const ZDANIE_O_AUKCJACH = /[^.!?\n<>]*aukcj[^.!?\n<>]*[.!?]*/gi;
const ZEPSUTY_ZNAK = /�\s*/g;

/** Opis tekstowy (lista, wyszukiwarka, feed, meta). */
export function oczyscTekstOpisu(t: string | null | undefined): string | undefined {
  if (!t) return t ?? undefined;
  return t
    .replace(ZDANIE_O_AUKCJACH, "")
    .replace(ZEPSUTY_ZNAK, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Opis HTML (strona produktu). Usuwa też elementy, które zostały puste. */
export function oczyscHtmlOpisu(h: string | null | undefined): string | null {
  if (!h) return h ?? null;
  let s = h.replace(ZDANIE_O_AUKCJACH, "").replace(ZEPSUTY_ZNAK, "");
  const pusty = /<(h[1-6]|p|b|strong|em|i|u|span|li|ul|ol)\b[^>]*>(?:\s|&nbsp;|:\)|<br\s*\/?>)*<\/\1>/gi;
  // Kilka przebiegów: po usunięciu <b></b> może zostać puste <h1></h1>.
  for (let i = 0, poprz = ""; i < 4 && s !== poprz; i++) {
    poprz = s;
    s = s.replace(pusty, "");
  }
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Nagłówki z opisu Allegro o poziom niżej (h1→h2 … h5→h6) — na stronie produktu jedynym
 * <h1> ma być nazwa produktu (SEO). Tylko przy wyświetlaniu, nie przy zapisie do bazy.
 */
export function nizszeNaglowki(h: string | null | undefined): string | null {
  if (!h) return h ?? null;
  return h.replace(/<(\/?)h([1-6])(?=[\s>])/gi, (_, ukosnik: string, n: string) => `<${ukosnik}h${Math.min(Number(n) + 1, 6)}`);
}

// Zdjęcia z Allegro wklejone w opis: gdy w panelu cała galeria produktu została zastąpiona
// własnymi zdjęciami (żadne nie pochodzi z Allegro), opis też ma pokazywać nowe zdjęcia.
// Pierwsze stare zdjęcie w opisie zamieniamy na całą nową galerię, kolejne stare usuwamy.
// Opis w bazie zostaje bez zmian, więc import z Allegro niczego tu nie psuje.
const IMG_Z_ALLEGRO = /<img\b[^>]*\bsrc=["']https:\/\/a\.allegroimg\.com\/[^"']*["'][^>]*>/gi;

export function zdjeciaOpisuZGalerii(
  h: string | null | undefined,
  galeria: (string | null | undefined)[] | null | undefined,
  adres: (url: string) => string = (u) => u,
): string | null {
  if (!h) return h ?? null;
  const wlasne = (galeria ?? []).filter((z): z is string => !!z && !!z.trim());
  if (!wlasne.length || wlasne.some((z) => /allegroimg\.com/i.test(z))) return h;
  const nowe = wlasne.map((z) => `<img src="${adres(z).replace(/&/g, "&amp;").replace(/"/g, "%22")}" alt="" loading="lazy" />`).join("\n");
  let wstawiono = false;
  return h.replace(IMG_Z_ALLEGRO, () => {
    if (wstawiono) return "";
    wstawiono = true;
    return nowe;
  });
}
