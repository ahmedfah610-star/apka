import { nazwaBezRozmiarow, szczegoly } from "@/lib/allegroImport";
import { ladnaNazwa } from "@/lib/nazwa";
import { porownajRozmiary } from "@/lib/rozmiary";
import { odcisk, roznica } from "@/lib/odciskZdjecia";
import { plikZdjecia } from "@/lib/watpliwe";
import { dodajRozdzielone } from "@/lib/rozdzieloneProdukty";
import { opisBledu } from "@/lib/bledyAllegro";
import { linkiProduktow, type LinkProduktu } from "@/lib/linkiProduktow";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Duble: ta sama rzecz pokazana w sklepie jako kilka produktów (ten sam kolor i to samo zdjęcie
// główne — ten sam plik albo ten sam obraz wgrany ponownie). Najczęściej ta sama rzecz wystawiona
// na Allegro drugi raz w innej cenie albo stara oferta obok nowej. Panel → Duble: sprawdzenie ofert
// na Allegro (aktywna? ile sztuk? cena?) i scalenie w jeden produkt jednym kliknięciem.

export type ProduktDubla = {
  id: string;
  nazwa: string;
  kolor: string | null;
  cena: number;
  rozmiary: string[];
  zdjecie: string | null;
  zdjecia: string[];
  stan: number;
  reczna?: boolean; // grupa „do decyzji” (podobne, nie identyczne) — automat jej nie scala
};

/** Do jakiej różnicy odcisku uznajemy dwa zdjęcia główne za to samo zdjęcie (ostrożniej niż przy ofertach). */
export const PROG_DUBLA = 4;

const normKolor = (k: string | null | undefined) => (k ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const normNazwa = (n: string) => ladnaNazwa(nazwaBezRozmiarow(n || "")).toLowerCase().replace(/\s+/g, " ").trim();
const glowne = (p: ProduktDubla) => p.zdjecia[0] ?? p.zdjecie ?? null;

/**
 * Grupy dubli (czysta logika — odciski podaje wywołujący).
 * Łączymy dwa produkty, gdy mają ten sam kolor i: ten sam plik zdjęcia głównego, albo tę samą
 * nazwę i prawie identyczny odcisk zdjęcia głównego.
 */
export function grupujDuble(produkty: ProduktDubla[], odciski: Map<string, string | null>, pominiete: Set<string> = new Set()): ProduktDubla[][] {
  const lista = produkty.filter((p) => !pominiete.has(p.id) && glowne(p));
  const rodzic = new Map(lista.map((p) => [p.id, p.id]));
  const korzen = (x: string): string => {
    while (rodzic.get(x) !== x) {
      rodzic.set(x, rodzic.get(rodzic.get(x)!)!);
      x = rodzic.get(x)!;
    }
    return x;
  };
  const polacz = (a: string, b: string) => rodzic.set(korzen(b), korzen(a));
  const poPliku = new Map<string, string>();
  const poNazwie = new Map<string, ProduktDubla[]>();
  for (const p of lista) {
    const kol = normKolor(p.kolor);
    const kp = `${kol}|${plikZdjecia(glowne(p)!)}`;
    if (poPliku.has(kp)) polacz(poPliku.get(kp)!, p.id);
    else poPliku.set(kp, p.id);
    const kn = `${kol}|${normNazwa(p.nazwa)}`;
    poNazwie.set(kn, [...(poNazwie.get(kn) ?? []), p]);
  }
  for (const grupa of poNazwie.values())
    for (let i = 0; i < grupa.length; i++)
      for (let j = i + 1; j < grupa.length; j++) {
        const a = odciski.get(glowne(grupa[i])!);
        const b = odciski.get(glowne(grupa[j])!);
        if (a && b && roznica(a, b) <= PROG_DUBLA) polacz(grupa[i].id, grupa[j].id);
      }
  const grupy = new Map<string, ProduktDubla[]>();
  for (const p of lista) grupy.set(korzen(p.id), [...(grupy.get(korzen(p.id)) ?? []), p]);
  // Najpierw produkt z największym stanem (domyślnie zostaje), grupy z największą liczbą dubli na górze.
  return [...grupy.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort((a, b) => b.stan - a.stan || b.rozmiary.length - a.rozmiary.length))
    .sort((a, b) => b.length - a.length);
}

export const KLUCZ_NIE_DUBLE = "duble_ok";

/** Wszystkie widoczne produkty z Allegro + grupy dubli. Odciski liczymy tylko dla produktów o tej samej nazwie i kolorze. */
export async function znajdzDuble(sb: any, opcje: { bezOdciskow?: boolean } = {}): Promise<ProduktDubla[][]> {
  const wiersze: any[] = [];
  for (let od = 0; od < 20000; od += 1000) {
    const { data, error } = await sb
      .from("produkty")
      .select("id, nazwa, kolor, cena, rozmiary, zdjecie, zdjecia, stan, pop_nazwa:poprawki->>nazwa, pop_kolor:poprawki->>kolor")
      .like("id", "al-%")
      .eq("ukryty", false)
      .order("id")
      .range(od, od + 999);
    if (error) throw new Error(error.message);
    wiersze.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const produkty: ProduktDubla[] = wiersze.map((r) => ({
    id: String(r.id),
    nazwa: String(r.pop_nazwa ?? r.nazwa ?? ""),
    kolor: (r.pop_kolor ?? r.kolor ?? null) as string | null,
    cena: Number(r.cena) || 0,
    rozmiary: ((r.rozmiary ?? []) as unknown[]).map(String),
    zdjecie: r.zdjecie ?? null,
    zdjecia: ((r.zdjecia ?? []) as string[]).filter(Boolean),
    stan: Number(r.stan) || 0,
  }));
  const { data: ok } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_NIE_DUBLE).maybeSingle();
  const nieDuble = new Set<string>(((ok?.wartosc as { ids?: string[] } | null)?.ids ?? []).map(String));

  // Odciski tylko tam, gdzie nazwa i kolor się powtarzają (kilkadziesiąt miniatur, nie cały katalog).
  const licz = new Map<string, number>();
  for (const p of produkty) licz.set(`${normKolor(p.kolor)}|${normNazwa(p.nazwa)}`, (licz.get(`${normKolor(p.kolor)}|${normNazwa(p.nazwa)}`) ?? 0) + 1);
  // bezOdciskow (nocna synchronizacja): tylko ten sam plik zdjęcia — szybko, bez pobierania miniatur.
  const doOdcisku = opcje.bezOdciskow ? [] : [...new Set(produkty.filter((p) => (licz.get(`${normKolor(p.kolor)}|${normNazwa(p.nazwa)}`) ?? 0) > 1).map(glowne).filter((z): z is string => !!z))];
  const odciski = new Map<string, string | null>();
  for (let i = 0; i < doOdcisku.length; i += 12) {
    const czesc = doOdcisku.slice(i, i + 12);
    const wyn = await Promise.all(czesc.map(odcisk));
    czesc.forEach((u, k) => odciski.set(u, wyn[k]));
  }
  // Grupy dodane do decyzji ręcznie (widoczne produkty, których nie ma już w grupach automatycznych).
  const { data: rec } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_DUBLE_RECZNE).maybeSingle();
  const poId = new Map(produkty.map((p) => [p.id, p]));
  const auto = grupujDuble(produkty, odciski);
  const wAuto = new Set(auto.flat().map((p) => p.id));
  const reczne = (((rec?.wartosc as { grupy?: string[][] } | null)?.grupy ?? []) as string[][])
    .map((g) => g.map((id) => poId.get(id)).filter((p): p is ProduktDubla => !!p && !wAuto.has(p.id)).map((p) => ({ ...p, reczna: true })))
    .filter((g) => g.length > 1);
  // Grupa oznaczona „to nie duble” (wszystkie jej produkty) — pomijamy.
  return [...reczne, ...auto].filter((g) => !g.every((p) => nieDuble.has(p.id)));
}

export type OfertaNaAllegro = { oferta: string; rozmiar: string | null; status: string; sztuk: number | null; cena: number | null; blad?: string };

/** Stan powiązanych ofert na Allegro dla produktów z grupy (aktywna? ile sztuk? za ile?). */
export async function ofertyNaAllegro(sb: any, ids: string[]): Promise<Record<string, OfertaNaAllegro[]>> {
  const { data, error } = await sb.from("allegro_oferty").select("oferta_id, produkt_id, rozmiar").in("produkt_id", ids.slice(0, 10)).limit(200);
  if (error) throw new Error(error.message);
  const wynik: Record<string, OfertaNaAllegro[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const wiersze = (data ?? []) as { oferta_id: string; produkt_id: string; rozmiar: string | null }[];
  for (let i = 0; i < wiersze.length; i += 6) {
    await Promise.all(
      wiersze.slice(i, i + 6).map(async (w) => {
        try {
          const det = await szczegoly(w.oferta_id);
          wynik[w.produkt_id].push({
            oferta: w.oferta_id,
            rozmiar: w.rozmiar,
            status: String(det?.publication?.status ?? "?"),
            sztuk: det?.stock?.available != null ? Number(det.stock.available) : null,
            cena: det?.sellingMode?.price?.amount != null ? Number(det.sellingMode.price.amount) : null,
          });
        } catch (e) {
          const m = e instanceof Error ? e.message : "";
          // Oferta usunięta z Allegro (404) = zakończona, 0 sztuk — to pewna informacja, nie błąd odczytu.
          if (/→ 404/.test(m)) wynik[w.produkt_id].push({ oferta: w.oferta_id, rozmiar: w.rozmiar, status: "ENDED", sztuk: 0, cena: null });
          else wynik[w.produkt_id].push({ oferta: w.oferta_id, rozmiar: w.rozmiar, status: "błąd", sztuk: null, cena: null, blad: opisBledu(m) || "błąd" });
        }
      }),
    );
  }
  for (const id of ids) wynik[id]?.sort((a, b) => porownajRozmiary(a.rozmiar ?? "", b.rozmiar ?? ""));
  return wynik;
}

/** Nowe pola produktu głównego po scaleniu (czysta funkcja — testowalna). Stan rozmiaru: większy (jak synchronizacja przy kilku ofertach). */
export function polaczProdukty(glowny: any, inne: any[]): Record<string, unknown> {
  const sr: Record<string, number> = { ...(glowny.stan_rozmiary ?? {}) };
  const rozmiary = new Set<string>(((glowny.rozmiary ?? []) as unknown[]).map(String));
  const opisy: Record<string, string> = { ...(glowny.opis_rozmiary ?? {}) };
  let stanBez = Number(glowny.stan) || 0;
  for (const p of inne) {
    for (const r of ((p.rozmiary ?? []) as unknown[]).map(String)) {
      rozmiary.add(r);
      sr[r] = Math.max(Number(sr[r]) || 0, Number(p.stan_rozmiary?.[r]) || 0);
      if (!opisy[r] && p.opis_rozmiary?.[r]) opisy[r] = p.opis_rozmiary[r];
    }
    stanBez = Math.max(stanBez, Number(p.stan) || 0);
  }
  const lista = [...rozmiary].sort(porownajRozmiary);
  const maRozmiary = lista.length > 0;
  return {
    rozmiary: lista,
    stan_rozmiary: maRozmiary ? Object.fromEntries(lista.map((r) => [r, Number(sr[r]) || 0])) : glowny.stan_rozmiary ?? null,
    stan: maRozmiary ? lista.reduce((s, r) => s + (Number(sr[r]) || 0), 0) : stanBez,
    opis_rozmiary: Object.keys(opisy).length ? opisy : null,
  };
}

/** Scala duble w produkt główny: rozmiary i stany razem, oferty Allegro przepięte, duble ukryte
 *  (adres dubla przekierowuje na główny). Trwałe: import i synchronizacja tego nie cofną. */
export async function scalDuble(
  sb: any,
  glownyId: string,
  inneIds: string[],
  opcje: { nieaktualne?: string[] } = {},
): Promise<{ ok: boolean; blad?: string; linki?: LinkProduktu[] }> {
  const inneId = [...new Set(inneIds)].filter((x) => x && x !== glownyId).slice(0, 10);
  if (!inneId.length) return { ok: false, blad: "Wybierz produkty do scalenia." };
  const { data: wiersze, error } = await sb.from("produkty").select("*").in("id", [glownyId, ...inneId]);
  if (error) return { ok: false, blad: error.message };
  const glowny = (wiersze ?? []).find((w: any) => w.id === glownyId);
  const inne = (wiersze ?? []).filter((w: any) => inneId.includes(w.id));
  if (!glowny || inne.length !== inneId.length) return { ok: false, blad: "Nie ma któregoś z produktów." };

  // Nieaktualne (bez aktywnej oferty na Allegro) tylko ukrywamy — ich rozmiary i stany są nieaktualne.
  const nieakt = new Set(opcje.nieaktualne ?? []);
  const { error: e1 } = await sb.from("produkty").update(polaczProdukty(glowny, inne.filter((p: any) => !nieakt.has(p.id)))).eq("id", glownyId);
  if (e1) return { ok: false, blad: e1.message };
  const { error: e2 } = await sb.from("allegro_oferty").update({ produkt_id: glownyId }).in("produkt_id", inneId);
  if (e2) return { ok: false, blad: e2.message };
  for (const p of inne) {
    const pop = p.poprawki && typeof p.poprawki === "object" ? { ...p.poprawki } : {};
    pop.scalonyDo = glownyId;
    const { error: e3 } = await sb.from("produkty").update({ ukryty: true, stan: 0, stan_rozmiary: null, poprawki: pop }).eq("id", p.id);
    if (e3) return { ok: false, blad: e3.message };
  }
  await dodajRozdzielone(sb, [glownyId, ...inneId]); // scalanie przy imporcie ich nie przebuduje
  return { ok: true, linki: await linkiProduktow(sb, [glownyId]).catch(() => []) };
}

/** „To nie duble” — grupa znika z listy na stałe. */
export async function oznaczNieDuble(sb: any, ids: string[]): Promise<void> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_NIE_DUBLE).maybeSingle();
  const wszystkie = new Set<string>(((data?.wartosc as { ids?: string[] } | null)?.ids ?? []).map(String));
  for (const id of ids) wszystkie.add(id);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_NIE_DUBLE, wartosc: { ids: [...wszystkie] }, zaktualizowano: new Date().toISOString() });
}

/* ---------- Automatyczne porządkowanie grupy dubli ---------- */

export type PlanGrupy = { glowny: string | null; scal: string[]; nieaktualne: string[]; zostaja: string[]; powod?: string };

/**
 * Plan dla grupy (czysta logika): produkt bez żadnej aktywnej oferty na Allegro = nieaktualny (ukryć bez
 * jego rozmiarów, adres → główny). Z aktywnych zostaje ten z największym stanem, pozostałe aktywne scalamy
 * (rozmiary razem) — także przy innej cenie: cenę i stany ustawiamy potem z aktualnych ofert Allegro.
 * Produkt, którego ofert nie udało się sprawdzić, nie jest ruszany.
 */
export function planGrupy(produkty: { id: string; cena: number; stan: number; rozmiary: string[] }[], oferty: Record<string, OfertaNaAllegro[]>): PlanGrupy {
  const stanOfert = (id: string): "aktywny" | "nieaktualny" | "niepewny" => {
    const o = oferty[id] ?? [];
    if (o.some((x) => x.status === "ACTIVE")) return "aktywny";
    if (o.length && o.every((x) => x.blad)) return "niepewny";
    return "nieaktualny";
  };
  const aktywne = produkty.filter((p) => stanOfert(p.id) === "aktywny").sort((a, b) => b.stan - a.stan || b.rozmiary.length - a.rozmiary.length);
  const niepewne = produkty.filter((p) => stanOfert(p.id) === "niepewny").map((p) => p.id);
  if (!aktywne.length) return { glowny: null, scal: [], nieaktualne: [], zostaja: produkty.map((p) => p.id), powod: "żaden produkt nie ma aktywnej oferty na Allegro" };
  return {
    glowny: aktywne[0].id,
    scal: aktywne.slice(1).map((p) => p.id),
    nieaktualne: produkty.filter((p) => stanOfert(p.id) === "nieaktualny").map((p) => p.id),
    zostaja: niepewne,
    ...(niepewne.length ? { powod: "nie udało się sprawdzić ofert części produktów na Allegro — spróbuj później" } : {}),
  };
}

export type WynikPorzadku = { ok: boolean; blad?: string; plan?: PlanGrupy; linki?: LinkProduktu[]; stan?: Record<string, number>; cena?: { ok: boolean; cena?: number; bylo?: number; zmieniono?: boolean } };

export async function uporzadkujGrupe(sb: any, ids: string[]): Promise<WynikPorzadku> {
  const lista = [...new Set(ids)].slice(0, 10);
  const { data, error } = await sb.from("produkty").select("id, cena, stan, rozmiary, ukryty").in("id", lista);
  if (error) return { ok: false, blad: error.message };
  const produkty = ((data ?? []) as any[])
    .filter((p) => !p.ukryty)
    .map((p) => ({ id: String(p.id), cena: Number(p.cena) || 0, stan: Number(p.stan) || 0, rozmiary: ((p.rozmiary ?? []) as unknown[]).map(String) }));
  if (produkty.length < 2) return { ok: true, plan: { glowny: null, scal: [], nieaktualne: [], zostaja: [], powod: "już uporządkowane" } };
  const plan = planGrupy(produkty, await ofertyNaAllegro(sb, produkty.map((p) => p.id)));
  // Kopia 1:1 (ta sama cena i te same rozmiary), a żadna karta nie ma aktywnej oferty w powiązaniach:
  // zostawiamy jedną (z największym stanem), resztę ukrywamy — nic nie ginie, to te same dane.
  const kopia = new Set(produkty.map((p) => `${p.cena}|${[...p.rozmiary].sort().join(",")}`)).size === 1;
  if (!plan.glowny && kopia && !plan.powod?.includes("sprawdzić")) {
    const [gl, ...reszta] = [...produkty].sort((a, b) => b.stan - a.stan);
    Object.assign(plan, { glowny: gl.id, scal: [], nieaktualne: reszta.map((p) => p.id), zostaja: [], powod: undefined });
  }
  if (!plan.glowny || !(plan.scal.length + plan.nieaktualne.length)) return { ok: true, plan };
  const r = await scalDuble(sb, plan.glowny, [...plan.scal, ...plan.nieaktualne], { nieaktualne: plan.nieaktualne });
  if (!r.ok) return { ...r, plan };
  // Po scaleniu: stany i cena z aktualnych ofert Allegro (oferty dubli są już przy głównym).
  const { stanZAllegro } = await import("@/lib/stanAllegro");
  const { cenaZAllegro } = await import("@/lib/cenaAllegro");
  const stan = await stanZAllegro(sb, plan.glowny).catch(() => null);
  const cena = await cenaZAllegro(sb, plan.glowny).catch(() => null);
  return { ...r, plan, stan: stan?.ok ? stan.po : undefined, cena: cena ?? undefined };
}

/** Porządkowanie dubli do podanego czasu (nocna synchronizacja) — raport w ustawienia/duble_raport. */
export async function uporzadkujDubleWCzasie(sb: any, koniec: number) {
  const raport = { czas: new Date().toISOString(), grup: 0, uporzadkowane: 0, ukryte: 0, scalone: 0, pominiete: 0, bledy: 0 };
  if (Date.now() > koniec - 8000) return raport;
  // Najpierw oczywiste (te same rozmiary i ta sama cena — kopia 1:1), potem reszta.
  const oczywista = (g: ProduktDubla[]) => new Set(g.map((p) => `${p.cena}|${[...p.rozmiary].sort().join(",")}`)).size === 1;
  const grupy = (await znajdzDuble(sb, { bezOdciskow: true })).sort((a, b) => Number(oczywista(b)) - Number(oczywista(a)));
  raport.grup = grupy.length;
  const zmienione: string[] = [];
  for (const g of grupy) {
    if (Date.now() > koniec - 5000) break;
    if (g.some((p) => p.reczna)) continue; // podobne, nie identyczne — decyzja w panelu
    const r = await uporzadkujGrupe(sb, g.map((p) => p.id)).catch(() => null);
    if (!r?.ok) {
      raport.bledy++;
      continue;
    }
    if (!r.plan?.glowny || !(r.plan.scal.length + r.plan.nieaktualne.length)) {
      raport.pominiete++;
      continue;
    }
    raport.uporzadkowane++;
    raport.ukryte += r.plan.nieaktualne.length;
    raport.scalone += r.plan.scal.length;
    zmienione.push(...g.map((p) => p.id));
  }
  if (zmienione.length) {
    const { odswiezPoZmianieStanu } = await import("@/lib/rewalidacja");
    odswiezPoZmianieStanu(zmienione);
  }
  await sb.from("ustawienia").upsert({ klucz: "duble_raport", wartosc: raport, zaktualizowano: new Date().toISOString() });
  return raport;
}

/* ---------- Cofnięcie scalenia + grupy do decyzji dodane ręcznie ---------- */

type StanKarty = { rozmiary: string[]; stan_rozmiary: Record<string, number> | null };
const stanZKarty = (k: StanKarty) => ({
  rozmiary: k.rozmiary,
  stan_rozmiary: k.stan_rozmiary,
  stan: Object.values(k.stan_rozmiary ?? {}).reduce((s, v) => s + (Number(v) || 0), 0),
});

/** Cofa scalenie: dubel znów widoczny (bez przekierowania), jego oferty wracają do niego, obie karty mają rozmiary i stany sprzed scalenia. */
export async function cofnijScalenie(
  sb: any,
  o: { glowny: string; dubel: string; oferty: string[]; glownyPrzed: StanKarty; dubelPrzed: StanKarty },
): Promise<{ ok: boolean; blad?: string }> {
  const { data: d } = await sb.from("produkty").select("id, poprawki").eq("id", o.dubel).maybeSingle();
  if (!d) return { ok: false, blad: "Nie ma dubla." };
  const pop = d.poprawki && typeof d.poprawki === "object" ? { ...d.poprawki } : {};
  delete pop.scalonyDo;
  const e1 = (await sb.from("produkty").update({ ukryty: false, poprawki: Object.keys(pop).length ? pop : null, ...stanZKarty(o.dubelPrzed) }).eq("id", o.dubel)).error;
  if (e1) return { ok: false, blad: e1.message };
  if (o.oferty.length) {
    const e2 = (await sb.from("allegro_oferty").update({ produkt_id: o.dubel }).in("oferta_id", o.oferty)).error;
    if (e2) return { ok: false, blad: e2.message };
  }
  const e3 = (await sb.from("produkty").update(stanZKarty(o.glownyPrzed)).eq("id", o.glowny)).error;
  if (e3) return { ok: false, blad: e3.message };
  return { ok: true };
}

export const KLUCZ_DUBLE_RECZNE = "duble_reczne";

/** Grupa „może dubel” do decyzji w panelu (np. te same zdjęcia, ale inna nazwa koloru). */
export async function dodajGrupeDoDecyzji(sb: any, ids: string[]): Promise<void> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_DUBLE_RECZNE).maybeSingle();
  const grupy: string[][] = ((data?.wartosc as { grupy?: string[][] } | null)?.grupy ?? []).filter((g) => !g.every((x) => ids.includes(x)));
  grupy.push([...new Set(ids)]);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_DUBLE_RECZNE, wartosc: { grupy }, zaktualizowano: new Date().toISOString() });
}
