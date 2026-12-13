/* eslint-disable @typescript-eslint/no-explicit-any */
import { wspolneZdjecie } from "@/lib/odciskZdjecia";
import { porownajRozmiary } from "@/lib/rozmiary";

// Wątpliwe dopasowania ofert Allegro do produktów sklepu.
// Nowa oferta trafia do istniejącego produktu automatycznie tylko wtedy, gdy oprócz tytułu,
// koloru i ceny ma z nim WSPÓLNE ZDJĘCIE (ten sam plik albo to samo zdjęcie wgrane ponownie). Inaczej (np. ten sam tytuł, a inna kamizelka) czeka
// w panelu „Do sprawdzenia” na decyzję: „ten sam produkt” albo „inny produkt”.

export const KLUCZ_DO_SPRAWDZENIA = "allegro_do_sprawdzenia";
const MAX_WPISOW = 300;

export type DaneZdjec = { zdjecia?: string[] | null; opis_html?: string | null; opis_rozmiary?: Record<string, string> | null };

/** Nazwa pliku zdjęcia (to samo zdjęcie bywa jako original / s720 / s180). */
export const plikZdjecia = (u: string) => (u.split("?")[0].split("/").pop() ?? u).toLowerCase();

/** Adresy zdjęć z HTML opisu. */
export function zdjeciaZOpisu(html: string | null | undefined): string[] {
  if (!html) return [];
  return [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
}

const zOpisow = (d: DaneZdjec) => [d.opis_html, ...Object.values(d.opis_rozmiary ?? {})].flatMap(zdjeciaZOpisu);

/**
 * Czy oferta to na pewno ten sam produkt (po zdjęciach)?
 * Zdjęcia z opisu oferty są najlepszym śladem (sprzedawca kopiuje galerię przy „wystaw podobną”,
 * ale zdjęcie w opisie zwykle zmienia) — gdy są, przynajmniej jedno musi być w produkcie.
 * Bez zdjęć w opisie wystarczy, że jedno z 2 pierwszych zdjęć galerii jest w produkcie.
 * „Wspólne” = ten sam plik albo to samo zdjęcie wgrane ponownie (odcisk zdjęcia, lib/odciskZdjecia).
 */
export async function pewneDopasowanie(oferta: DaneZdjec, produkt: DaneZdjec): Promise<boolean> {
  const prodUrl = [...(produkt.zdjecia ?? []), ...zOpisow(produkt)];
  const prod = new Set(prodUrl.map(plikZdjecia));
  const opisOferty = zOpisow(oferta);
  // Z galerii tylko 2 pierwsze zdjęcia — dalej bywają wspólne kolaże („wszystkie kolory spodni”),
  // które pasowałyby do wielu różnych produktów.
  // Z opisu tylko pierwsze zdjęcie (dalej bywają dorzucone zdjęcia innych rzeczy i kolaże).
  const wzor = opisOferty.length ? opisOferty.slice(0, 1) : (oferta.zdjecia ?? []).slice(0, 2);
  if (wzor.map(plikZdjecia).some((z) => prod.has(z))) return true;
  return wspolneZdjecie(wzor, prodUrl);
}

/** Zdjęcia oferty do pokazania w panelu (najpierw z opisu — tam widać, co to naprawdę jest). */
export const zdjeciaDoPodgladu = (oferta: DaneZdjec) => [...new Set([...zOpisow(oferta), ...(oferta.zdjecia ?? [])])].slice(0, 6);

export type WpisDoSprawdzenia = {
  oferta: string;
  nazwa: string;
  rozmiar: string | null;
  cena: number | null;
  zdjecia: string[];
  kandydaci: string[]; // id produktów, do których oferta pasuje tytułem/kolorem/ceną
  powod: string;
  czas: string;
};

export async function listaDoSprawdzenia(sb: any): Promise<WpisDoSprawdzenia[]> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_DO_SPRAWDZENIA).maybeSingle();
  const l = (data?.wartosc as { wpisy?: unknown } | null)?.wpisy;
  return Array.isArray(l) ? (l as WpisDoSprawdzenia[]) : [];
}

async function zapisz(sb: any, wpisy: WpisDoSprawdzenia[]): Promise<void> {
  await sb
    .from("ustawienia")
    .upsert({ klucz: KLUCZ_DO_SPRAWDZENIA, wartosc: { wpisy: wpisy.slice(-MAX_WPISOW) }, zaktualizowano: new Date().toISOString() });
}

/** Oferty usunięte z „Do sprawdzenia” ręcznie — nie wracają przy kolejnych synchronizacjach. */
export const KLUCZ_POMINIETYCH = "do_sprawdzenia_pominiete";

export async function pominieteOferty(sb: any): Promise<Set<string>> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_POMINIETYCH).maybeSingle();
  const ids = (data?.wartosc as { ids?: unknown } | null)?.ids;
  return new Set(Array.isArray(ids) ? ids.map(String) : []);
}

/** „Usuń z listy”: oferta znika z kolejki i nie wraca. */
export async function pominOferte(sb: any, oferta: string): Promise<void> {
  const ids = await pominieteOferty(sb);
  ids.add(oferta);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_POMINIETYCH, wartosc: { ids: [...ids].slice(-2000) }, zaktualizowano: new Date().toISOString() });
  await usunZeSprawdzenia(sb, [oferta]);
}

/** Dopisuje wpisy (ta sama oferta — aktualizacja). Jeden zapis na partię. Pominięte ręcznie — nie wracają. */
export async function dodajDoSprawdzenia(sb: any, wszystkieNowe: Omit<WpisDoSprawdzenia, "czas">[]): Promise<void> {
  if (!wszystkieNowe.length) return;
  const pominiete = await pominieteOferty(sb);
  const nowe = wszystkieNowe.filter((n) => !pominiete.has(n.oferta));
  if (!nowe.length) return;
  const obecne = await listaDoSprawdzenia(sb);
  const poOfercie = new Map(obecne.map((w) => [w.oferta, w]));
  const czas = new Date().toISOString();
  for (const n of nowe) poOfercie.set(n.oferta, { ...(poOfercie.get(n.oferta) ?? {}), ...n, czas: poOfercie.get(n.oferta)?.czas ?? czas });
  await zapisz(sb, [...poOfercie.values()]);
}

export async function usunZeSprawdzenia(sb: any, oferty: string[]): Promise<void> {
  const usun = new Set(oferty);
  const obecne = await listaDoSprawdzenia(sb);
  const zostaje = obecne.filter((w) => !usun.has(w.oferta));
  if (zostaje.length !== obecne.length) await zapisz(sb, zostaje);
}

/** Dane zdjęć produktu (pojedyncze lekkie zapytanie — tylko dla kandydata). */
export async function zdjeciaProduktu(sb: any, id: string): Promise<DaneZdjec | null> {
  const { data } = await sb.from("produkty").select("zdjecia, opis_html, opis_rozmiary").eq("id", id).maybeSingle();
  return data ?? null;
}

/** Rozmiary pogrupowane po wspólnych zdjęciach w opisach; ≥2 grupy = możliwie różne rzeczy. */
export function grupyZdjec(opisy: Record<string, string> | null): { rozmiary: string[]; zdjecie: string }[] {
  const zdj = Object.entries(opisy ?? {})
    .map(([r, h]) => ({ r, z: zdjeciaZOpisu(h) }))
    .filter((x) => x.z.length);
  const grupy: { rozmiary: string[]; pliki: Set<string>; zdjecie: string }[] = [];
  for (const { r, z } of zdj) {
    const pliki = new Set(z.map(plikZdjecia));
    const pasujace = grupy.filter((g) => [...pliki].some((p) => g.pliki.has(p)));
    const g = pasujace[0] ?? { rozmiary: [], pliki: new Set<string>(), zdjecie: z[0] };
    if (!pasujace.length) grupy.push(g);
    for (const inna of pasujace.slice(1)) {
      g.rozmiary.push(...inna.rozmiary);
      inna.pliki.forEach((p) => g.pliki.add(p));
      grupy.splice(grupy.indexOf(inna), 1);
    }
    g.rozmiary.push(r);
    pliki.forEach((p) => g.pliki.add(p));
  }
  return grupy.map((g) => ({ rozmiary: g.rozmiary.sort(porownajRozmiary), zdjecie: g.zdjecie }));
}
