// Test A/B doradcy AI — klucze w przeglądarce i dane dołączane do zamówienia.

export const KLUCZ_GRUPY = "bobas-doradca-grupa";
export const KLUCZ_UZYCIA = "bobas-doradca-uzyl";
export const KLUCZ_ROZMOWY = "bobas-doradca-rozmowa";

/** Do zamówienia (test A/B): grupa („z” widzi doradcę, „bez” nie, „wymuszona” = test), czy pisał z doradcą i id rozmowy. */
export function grupaDoradcy(): { grupa?: string; uzyl?: boolean; rozmowa?: string } | undefined {
  try {
    const g = localStorage.getItem(KLUCZ_GRUPY);
    if (!g) return undefined;
    const r = JSON.parse(sessionStorage.getItem(KLUCZ_ROZMOWY) || "null") as { id?: string; wiadomosci?: unknown[] } | null;
    return { grupa: g, uzyl: localStorage.getItem(KLUCZ_UZYCIA) === "1", rozmowa: r?.id && r.wiadomosci?.length ? r.id : undefined };
  } catch {
    return undefined;
  }
}
