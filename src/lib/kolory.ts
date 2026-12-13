import { nazwaBezRozmiarow, hash36 } from "@/lib/allegroImport";
import { ladnaNazwa } from "@/lib/nazwa";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Rodziny kolorów — ŁĄCZONE RĘCZNIE w panelu (Produkty → Kolory). Każdy kolor zostaje osobnym
// produktem (swoje oferty Allegro, stany, zdjęcia, opis, cena); łączy je tylko wspólny `poprawki.model`.
// Na stronie produktu — kafelki kolorów (przełącza się wszystko, z opisem), na liście — jedna karta
// „N kolorów”. Synchronizacja i import nie ruszają `poprawki`, więc połączenie jest trwałe.

export type KartaKoloru = { id: string; nazwa: string; kolor: string | null; cena: number; zdjecie: string | null; rozmiary: string[]; stan: number; model: string | null };

/** Klucz nazwy do propozycji: bez rozmiarów, wielkości liter i znaków przestankowych. */
export const nazwaDoKolorow = (n: string) =>
  ladnaNazwa(nazwaBezRozmiarow(n || ""))
    .toLowerCase()
    .replace(/[^a-ząćęłńóśźż0-9]+/g, " ")
    .trim();
const normKolor = (k: string | null) => (k ?? "").toLowerCase().trim();

/**
 * Propozycje (czysta logika): karty o tej samej nazwie w co najmniej dwóch kolorach, których jeszcze
 * nie łączy wspólny model. Grupa odrzucona („to różne wzory”) nie wraca, dopóki nie dojdzie nowa karta.
 */
export function propozycjeKolorow(karty: KartaKoloru[], odrzucone: Set<string>): KartaKoloru[][] {
  const grupy = new Map<string, KartaKoloru[]>();
  // Ta sama nazwa i ta sama cena — kolory jednego wzoru mają zwykle jedną cenę; pod ogólną nazwą
  // („Komplet dres niemowlęcy…”) w różnych cenach kryją się różne wzory.
  for (const k of karty) {
    const n = nazwaDoKolorow(k.nazwa);
    if (n) grupy.set(`${n}|${k.cena.toFixed(2)}`, [...(grupy.get(`${n}|${k.cena.toFixed(2)}`) ?? []), k]);
  }
  const wynik: KartaKoloru[][] = [];
  for (const g of grupy.values()) {
    if (new Set(g.map((k) => normKolor(k.kolor))).size < 2) continue;
    // Wszystkie w jednej rodzinie — nic do zrobienia.
    const modele = new Set(g.map((k) => k.model ?? `solo:${k.id}`));
    if (modele.size < 2) continue;
    if (odrzucone.has(kluczGrupy(g))) continue;
    wynik.push([...g].sort((a, b) => normKolor(a.kolor).localeCompare(normKolor(b.kolor), "pl") || b.stan - a.stan));
  }
  return wynik.sort((a, b) => b.length - a.length);
}

export const kluczGrupy = (g: { id: string }[]) => g.map((k) => k.id).sort().join(",");

const KLUCZ_ODRZUCONYCH = "kolory_odrzucone";

async function wszystkieKarty(sb: any): Promise<KartaKoloru[]> {
  const w: any[] = [];
  for (let od = 0; od < 20000; od += 1000) {
    const { data, error } = await sb
      .from("produkty")
      .select("id, nazwa, kolor, cena, zdjecie, rozmiary, stan, poprawki")
      .eq("ukryty", false)
      .order("id")
      .range(od, od + 999);
    if (error) throw new Error(error.message);
    w.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return w.map((r) => ({
    id: String(r.id),
    nazwa: ladnaNazwa(String(r.poprawki?.nazwa ?? r.nazwa ?? "")),
    kolor: (r.poprawki?.kolor ?? r.kolor ?? null) as string | null,
    cena: Number(r.cena) || 0,
    zdjecie: r.zdjecie ?? null,
    rozmiary: ((r.rozmiary ?? []) as unknown[]).map(String),
    stan: Number(r.stan) || 0,
    model: typeof r.poprawki?.model === "string" && r.poprawki.model.trim() ? r.poprawki.model.trim() : null,
  }));
}

export async function stanKolorow(sb: any): Promise<{ propozycje: KartaKoloru[][]; rodziny: KartaKoloru[][] }> {
  const karty = await wszystkieKarty(sb);
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_ODRZUCONYCH).maybeSingle();
  const odrzucone = new Set<string>(((data?.wartosc as { grupy?: string[] } | null)?.grupy ?? []).map(String));
  const poModelu = new Map<string, KartaKoloru[]>();
  for (const k of karty) if (k.model) poModelu.set(k.model, [...(poModelu.get(k.model) ?? []), k]);
  const rodziny = [...poModelu.values()].filter((g) => g.length > 1).sort((a, b) => a[0].nazwa.localeCompare(b[0].nazwa, "pl"));
  return { propozycje: propozycjeKolorow(karty, odrzucone), rodziny };
}

async function ustawModel(sb: any, id: string, model: string | null): Promise<string | null> {
  const { data } = await sb.from("produkty").select("poprawki").eq("id", id).maybeSingle();
  if (!data) return "Nie ma produktu " + id;
  const pop = data.poprawki && typeof data.poprawki === "object" ? { ...data.poprawki } : {};
  if (model) pop.model = model;
  else delete pop.model;
  const { error } = await sb.from("produkty").update({ poprawki: Object.keys(pop).length ? pop : null }).eq("id", id);
  return error ? error.message : null;
}

/** Łączy karty w jedną rodzinę kolorów. Gdy któraś już ma model — reszta dołącza do niego. */
export async function polaczKolory(sb: any, ids: string[]): Promise<{ ok: boolean; blad?: string; model?: string }> {
  const lista = [...new Set(ids)].slice(0, 20);
  if (lista.length < 2) return { ok: false, blad: "Zaznacz co najmniej dwa kolory." };
  const { data } = await sb.from("produkty").select("id, poprawki").in("id", lista);
  const istniejacy = ((data ?? []) as any[]).map((r) => r.poprawki?.model).find((m) => typeof m === "string" && m.trim());
  const model = istniejacy ?? `r-${hash36(lista.slice().sort().join(","))}`;
  for (const id of lista) {
    const blad = await ustawModel(sb, id, model);
    if (blad) return { ok: false, blad };
  }
  return { ok: true, model };
}

/** Odłącza kartę od rodziny (znów osobno). */
export async function odlaczKolor(sb: any, id: string): Promise<{ ok: boolean; blad?: string }> {
  const blad = await ustawModel(sb, id, null);
  return blad ? { ok: false, blad } : { ok: true };
}

/** „To różne wzory” — propozycja nie wraca (dopóki do grupy nie dojdzie nowa karta). */
export async function odrzucPropozycje(sb: any, ids: string[]): Promise<void> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_ODRZUCONYCH).maybeSingle();
  const grupy = new Set<string>(((data?.wartosc as { grupy?: string[] } | null)?.grupy ?? []).map(String));
  grupy.add(kluczGrupy(ids.map((id) => ({ id }))));
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_ODRZUCONYCH, wartosc: { grupy: [...grupy] }, zaktualizowano: new Date().toISOString() });
}
