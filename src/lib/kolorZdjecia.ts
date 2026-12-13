import jpeg from "jpeg-js";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Kolor z opisu produktu kontra kolor na zdjęciu. Liczymy, jaka część zdjęcia (bez białego tła
// i skóry lalek/dzieci) ma kolor zgodny z opisem. Rozpoznawanie koloru ze zdjęcia bywa mylne
// (szałwiowa zieleń wygląda na szarą, khaki moro na czarne), więc system NICZEGO nie zmienia sam —
// przy niezgodności pyta w panelu (Produkty → Kolory).

export type KlasaZdjecia =
  | "czarny" | "szary" | "biały" | "beżowy" | "brązowy" | "czerwony" | "bordowy" | "różowy" | "fioletowy"
  | "niebieski" | "granatowy" | "turkusowy" | "zielony" | "khaki" | "żółty" | "pomarańczowy";

function hsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}

export function klasaPiksela(h: number, s: number, v: number): KlasaZdjecia {
  if (v < 0.2) return "czarny";
  if (s < 0.16 || (s < 0.25 && v < 0.35)) return v < 0.42 ? "czarny" : v < 0.8 ? "szary" : "biały";
  if (h < 15 || h >= 345) return v < 0.45 ? "bordowy" : s < 0.45 && v > 0.75 ? "różowy" : "czerwony";
  if (h < 40) return v < 0.5 ? "brązowy" : s < 0.4 ? "beżowy" : "pomarańczowy";
  if (h < 65) return s < 0.4 ? "beżowy" : v < 0.55 ? "khaki" : "żółty";
  if (h < 165) return v < 0.4 || s < 0.35 ? "khaki" : "zielony";
  if (h < 200) return "turkusowy";
  if (h < 255) return v < 0.45 ? "granatowy" : "niebieski";
  if (h < 290) return "fioletowy";
  return "różowy";
}

/** Udział kolorów na zdjęciu w % (bez tła i skóry). Miniatura s180 z Allegro. */
export async function kolorySzdjecia(url: string): Promise<Partial<Record<KlasaZdjecia, number>> | null> {
  if (!/^https:\/\/a\.allegroimg\.com\//.test(url)) return null;
  const u = url.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s180/");
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const { width: w, height: h, data } = jpeg.decode(Buffer.from(await r.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 32 });
    const ile: Record<string, number> = {};
    let n = 0;
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const R = data[i];
        const G = data[i + 1];
        const B = data[i + 2];
        if (R > 232 && G > 232 && B > 232) continue; // białe tło
        const [hh, s, v] = hsv(R, G, B);
        if (hh >= 5 && hh <= 35 && s > 0.18 && s < 0.6 && v > 0.55) continue; // skóra (lalki, dzieci)
        const k = klasaPiksela(hh, s, v);
        ile[k] = (ile[k] ?? 0) + 1;
        n++;
      }
    if (!n) return null;
    return Object.fromEntries(Object.entries(ile).map(([k, c]) => [k, Math.round((c / n) * 100)]));
  } catch {
    return null;
  }
}

// Kolor z opisu → rodzina → kolory zdjęcia uznawane za zgodne (z zapasem na odcienie i oświetlenie).
const RODZINY: [RegExp, string][] = [
  [/granatow/, "granatowy"], [/grafit|antracyt/, "grafit"], [/bordow|wiśni/, "bordowy"], [/khaki|kaki|oliwk/, "khaki"],
  [/turkus|mięt|morsk/, "turkusowy"], [/ecru/, "ecru"], [/kremow/, "kremowy"], [/beż|bez\b|camel/, "beżowy"], [/brąz|brąż|czekolad/, "brązowy"],
  [/czarn/, "czarny"], [/szar|siw|gołęb|popiel/, "szary"], [/biał/, "biały"], [/czerwon/, "czerwony"], [/malin|różow|róż|fuksj/, "różowy"],
  [/fiolet|liliow|lawend/, "fioletowy"], [/niebiesk|błękit|chabr/, "niebieski"], [/zielon/, "zielony"], [/żółt|musztard/, "żółty"],
  [/pomarańcz|brzoskw|łososi/, "pomarańczowy"],
];
const ZGODNE: Record<string, KlasaZdjecia[]> = {
  czarny: ["czarny", "szary", "granatowy"], szary: ["szary", "czarny", "biały", "beżowy"], grafit: ["szary", "czarny", "granatowy"],
  biały: ["biały", "szary", "beżowy"], ecru: ["biały", "beżowy", "szary"], kremowy: ["biały", "beżowy"],
  beżowy: ["beżowy", "biały", "szary", "brązowy", "khaki"], brązowy: ["brązowy", "beżowy", "bordowy", "czarny", "khaki"],
  czerwony: ["czerwony", "bordowy", "różowy"], bordowy: ["bordowy", "czerwony", "fioletowy", "brązowy"],
  różowy: ["różowy", "czerwony", "fioletowy", "biały"], fioletowy: ["fioletowy", "różowy", "granatowy", "niebieski"],
  niebieski: ["niebieski", "granatowy", "turkusowy", "szary"], granatowy: ["granatowy", "niebieski", "czarny", "fioletowy"],
  turkusowy: ["turkusowy", "niebieski", "zielony"], zielony: ["zielony", "khaki", "turkusowy"], khaki: ["khaki", "zielony", "beżowy", "brązowy"],
  żółty: ["żółty", "beżowy", "pomarańczowy", "khaki"], pomarańczowy: ["pomarańczowy", "czerwony", "żółty", "brązowy", "różowy"],
};

/** Rodzina koloru z opisu („niebieski (granatowy)” → granatowy) albo null (wielokolorowy, inny, brak). */
export function rodzinaKoloru(kolor: string | null | undefined): string | null {
  const k = String(kolor ?? "").toLowerCase();
  for (const [re, r] of RODZINY) if (re.test(k)) return r;
  return null;
}

export const PROG_PYTANIA = 20; // poniżej tylu % zgodnych pikseli — pytamy

export type OcenaKoloru = { zgodnosc: number; naZdjeciu: KlasaZdjecia | null; pytac: boolean };

/** Ocena (czysta funkcja — testowalna): ile % zdjęcia pasuje do koloru z opisu i czy zapytać. */
export function ocenKolor(kolor: string | null | undefined, udzial: Partial<Record<KlasaZdjecia, number>> | null): OcenaKoloru {
  const r = rodzinaKoloru(kolor);
  if (!udzial || !r) return { zgodnosc: 100, naZdjeciu: null, pytac: false };
  const zgodnosc = (ZGODNE[r] ?? []).reduce((s, k) => s + (udzial[k] ?? 0), 0);
  const naZdjeciu = (Object.entries(udzial).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as KlasaZdjecia) ?? null;
  return { zgodnosc, naZdjeciu, pytac: zgodnosc < PROG_PYTANIA };
}

/* ---------- Kolejka pytań w panelu ---------- */

export type PytanieKoloru = { id: string; kolor: string | null; naZdjeciu: KlasaZdjecia | null; zgodnosc: number; czas: string };
const KLUCZ_PYTAN = "kolory_pytania";
const KLUCZ_OK = "kolory_ok"; // id|kolor — potwierdzone „kolor dobry” (pyta znowu, gdy kolor się zmieni)

export async function pytaniaKolorow(sb: any): Promise<PytanieKoloru[]> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_PYTAN).maybeSingle();
  const w = (data?.wartosc as { wpisy?: PytanieKoloru[] } | null)?.wpisy;
  return Array.isArray(w) ? w : [];
}
async function zapiszPytania(sb: any, wpisy: PytanieKoloru[]) {
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_PYTAN, wartosc: { wpisy: wpisy.slice(-500) }, zaktualizowano: new Date().toISOString() });
}
async function potwierdzone(sb: any): Promise<Set<string>> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_OK).maybeSingle();
  return new Set(((data?.wartosc as { ids?: string[] } | null)?.ids ?? []).map(String));
}

/** Sprawdza produkty (zdjęcie główne vs kolor z opisu) i aktualizuje kolejkę pytań. */
export async function sprawdzKolory(sb: any, ids: string[]): Promise<{ sprawdzone: number; pytania: number }> {
  const lista = [...new Set(ids)].slice(0, 25);
  const { data } = await sb.from("produkty").select("id, kolor, zdjecie, zdjecia, poprawki, ukryty").in("id", lista);
  const ok = await potwierdzone(sb);
  const wyniki = await Promise.all(
    ((data ?? []) as any[]).map(async (p) => {
      const kolor = (p.poprawki?.kolor ?? p.kolor ?? null) as string | null;
      const z = ((p.zdjecia ?? []) as string[]).find(Boolean) ?? p.zdjecie;
      if (p.ukryty || !z || ok.has(`${p.id}|${kolor ?? ""}`)) return { id: String(p.id), pytanie: null };
      const o = ocenKolor(kolor, await kolorySzdjecia(z));
      return { id: String(p.id), pytanie: o.pytac ? { id: String(p.id), kolor, naZdjeciu: o.naZdjeciu, zgodnosc: o.zgodnosc, czas: new Date().toISOString() } : null };
    }),
  );
  const sprawdzone = new Set(wyniki.map((w) => w.id));
  const nowe = wyniki.map((w) => w.pytanie).filter((x): x is PytanieKoloru => !!x);
  const reszta = (await pytaniaKolorow(sb)).filter((p) => !sprawdzone.has(p.id));
  await zapiszPytania(sb, [...reszta, ...nowe]);
  return { sprawdzone: sprawdzone.size, pytania: nowe.length };
}

/** „Kolor dobry” — nie pytamy, dopóki kolor w opisie się nie zmieni. */
export async function kolorDobry(sb: any, id: string, kolor: string | null): Promise<void> {
  const ok = await potwierdzone(sb);
  ok.add(`${id}|${kolor ?? ""}`);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_OK, wartosc: { ids: [...ok].slice(-5000) }, zaktualizowano: new Date().toISOString() });
  await zapiszPytania(sb, (await pytaniaKolorow(sb)).filter((p) => p.id !== id));
}

/** „Zmień kolor” — poprawka z panelu (synchronizacja i import jej nie nadpiszą). */
export async function zmienKolor(sb: any, id: string, kolor: string): Promise<{ ok: boolean; blad?: string }> {
  const { data } = await sb.from("produkty").select("poprawki").eq("id", id).maybeSingle();
  if (!data) return { ok: false, blad: "Nie ma takiego produktu." };
  const pop = data.poprawki && typeof data.poprawki === "object" ? { ...data.poprawki } : {};
  pop.kolor = kolor;
  const { error } = await sb.from("produkty").update({ kolor, poprawki: pop }).eq("id", id);
  if (error) return { ok: false, blad: error.message };
  await kolorDobry(sb, id, kolor);
  return { ok: true };
}
