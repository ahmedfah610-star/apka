// Metody płatności pokazywane w zamówieniu. Wszystkie idą przez Przelewy24 — wybór w sklepie
// przekazujemy do P24 (pole `method` przy rejestracji), więc klient trafia od razu do wybranej metody
// zamiast na listę wszystkich banków. „Szybki przelew” = bez metody → zwykła lista banków P24.
// Numery metod z konta P24 (panel: /api/admin/platnosci): 252 Apple Pay, 264 Google Pay, 154 BLIK, 241 karta.

export type IdPlatnosci = "apple" | "google" | "blik" | "przelew" | "karta";

export interface MetodaPlatnosci {
  id: IdPlatnosci;
  nazwa: string;
  opis: string;
  p24: number | null; // null = lista banków na stronie Przelewy24
  portfel?: "apple" | "google"; // pokazujemy tylko na urządzeniach, które je obsługują
  znak?: string;
}

export const METODY_PLATNOSCI: MetodaPlatnosci[] = [
  { id: "apple", nazwa: "Apple Pay", opis: "Zapłać Face ID lub Touch ID", p24: 252, portfel: "apple" },
  { id: "google", nazwa: "Google Pay", opis: "Zapłać kartą zapisaną w telefonie", p24: 264, portfel: "google" },
  { id: "blik", nazwa: "BLIK", opis: "Kod 6 cyfr z aplikacji Twojego banku", p24: 154, znak: "najpopularniejszy" },
  { id: "przelew", nazwa: "Szybki przelew — Przelewy24", opis: "mBank, PKO BP, ING, Pekao, Millennium i 20+ banków", p24: null },
  { id: "karta", nazwa: "Karta płatnicza", opis: "Visa, Mastercard", p24: 241 },
];

export function metodaPlatnosci(id: unknown): MetodaPlatnosci | undefined {
  return METODY_PLATNOSCI.find((m) => m.id === id);
}

/** Numer metody dla Przelewy24 (undefined = bez wskazania → lista banków na stronie P24). */
export function metodaP24(id: unknown): number | undefined {
  return metodaPlatnosci(id)?.p24 ?? undefined;
}

export type Portfele = { apple: boolean; google: boolean };

/** Metody widoczne na danym urządzeniu (portfele tylko tam, gdzie działają). */
export function metodyDlaUrzadzenia(p: Portfele): MetodaPlatnosci[] {
  return METODY_PLATNOSCI.filter((m) => !m.portfel || p[m.portfel]);
}

/** Domyślnie zaznaczona metoda: Apple Pay na urządzeniach Apple, Google Pay na Androidzie, inaczej BLIK. */
export function domyslnaPlatnosc(p: Portfele, android: boolean): IdPlatnosci {
  if (p.apple) return "apple";
  if (p.google && android) return "google";
  return "blik";
}

/** Wykrycie portfeli w przeglądarce (tylko po stronie klienta). */
export function wykryjPortfele(): { portfele: Portfele; android: boolean } {
  if (typeof window === "undefined") return { portfele: { apple: false, google: false }, android: false };
  const ua = navigator.userAgent;
  let apple = false;
  try {
    const s = (window as unknown as { ApplePaySession?: { canMakePayments?: () => boolean } }).ApplePaySession;
    apple = !!s?.canMakePayments?.();
  } catch {
    apple = false;
  }
  const android = /Android/i.test(ua);
  // Google Pay: Android (każda przeglądarka) albo Chrome na komputerze; nie na urządzeniach Apple.
  const chrome = /Chrome\//.test(ua) && !/Edg\/|OPR\/|SamsungBrowser/.test(ua);
  const google = !apple && (android || chrome) && !/iPhone|iPad|iPod/.test(ua);
  return { portfele: { apple, google }, android };
}
