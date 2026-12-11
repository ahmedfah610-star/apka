import { sbService } from "@/lib/supabase";
import { maskuj, type Wiadomosc } from "@/lib/asystent/bezpieczenstwo";

// Ustawienia doradcy (panel: włącz/wyłącz, % odwiedzających w teście A/B, wskazówki) i zapis
// rozmów do monitorowania (tabela asystent_rozmowy — supabase/asystent.sql). Gdy tabeli jeszcze
// nie ma, doradca działa normalnie, tylko bez zapisu rozmów.

export type UstawieniaDoradcy = { wlaczony: boolean; procent: number; wskazowki: string };
export const DOMYSLNE: UstawieniaDoradcy = { wlaczony: true, procent: 100, wskazowki: "" };
const KLUCZ = "asystent";
const KLUCZ_DNIA = "asystent_dzien";

let pamiec: { kiedy: number; u: UstawieniaDoradcy } | null = null;

export function poprawUstawienia(w: unknown): UstawieniaDoradcy {
  const o = (w ?? {}) as Partial<UstawieniaDoradcy>;
  const procent = Number(o.procent);
  return {
    wlaczony: typeof o.wlaczony === "boolean" ? o.wlaczony : DOMYSLNE.wlaczony,
    procent: Number.isFinite(procent) ? Math.max(0, Math.min(100, Math.round(procent))) : DOMYSLNE.procent,
    wskazowki: typeof o.wskazowki === "string" ? o.wskazowki.slice(0, 3000) : "",
  };
}

export async function ustawieniaDoradcy(swieze = false): Promise<UstawieniaDoradcy> {
  if (process.env.ASYSTENT_WYLACZONY === "1") return { ...DOMYSLNE, wlaczony: false };
  if (!swieze && pamiec && Date.now() - pamiec.kiedy < 60_000) return pamiec.u;
  const sb = sbService();
  let u = DOMYSLNE;
  if (sb) {
    const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ).maybeSingle();
    if (data?.wartosc) u = poprawUstawienia(data.wartosc);
  }
  pamiec = { kiedy: Date.now(), u };
  return u;
}

export async function zapiszUstawienia(u: UstawieniaDoradcy): Promise<boolean> {
  const sb = sbService();
  if (!sb) return false;
  const { error } = await sb.from("ustawienia").upsert({ klucz: KLUCZ, wartosc: u, zaktualizowano: new Date().toISOString() });
  if (!error) pamiec = { kiedy: Date.now(), u };
  return !error;
}

const dzienPl = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date());

/** Licznik wiadomości w sklepie na dziś; false = dzienny limit wyczerpany (bezpiecznik kosztów). */
export async function wDziennymLimicie(limit: number): Promise<boolean> {
  const sb = sbService();
  if (!sb) return true;
  const dzis = dzienPl();
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_DNIA).maybeSingle();
  const w = (data?.wartosc ?? {}) as { data?: string; n?: number };
  const n = w.data === dzis ? Number(w.n) || 0 : 0;
  if (n >= limit) return false;
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_DNIA, wartosc: { data: dzis, n: n + 1 }, zaktualizowano: new Date().toISOString() });
  return true;
}

// Cennik Claude Haiku 5.5 (USD za token; prompt do 100 tys. tokenów).
const CENA_WE = 0.1 / 1e6;
const CENA_WY = 0.5 / 1e6;

export type Zuzycie = { we: number; wy: number; zapisCache: number; odczytCache: number };
export const kosztUsd = (z: Zuzycie) => z.we * CENA_WE + z.zapisCache * CENA_WE * 1.25 + z.odczytCache * CENA_WE * 0.1 + z.wy * CENA_WY;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Zapis tury rozmowy (anonimowo — dane osobowe maskowane). Błąd zapisu nie psuje rozmowy. */
export async function zapiszTure(d: {
  id: string;
  historia: Wiadomosc[];
  odpowiedz: string;
  karty: string[];
  znaczniki: string[];
  bezWynikow: string[];
  zuzycie: Zuzycie;
  urzadzenie: string;
  strona: string;
  grupa: string;
}): Promise<void> {
  const sb = sbService();
  if (!sb || !UUID.test(d.id)) return;
  try {
    const { data: byl } = await sb.from("asystent_rozmowy").select("znaczniki, bez_wynikow, tokeny_we, tokeny_wy, koszt_usd, wiadomosci").eq("id", d.id).maybeSingle();
    // Zapisany przebieg + nowe pytanie i odpowiedź (przy pierwszej turze — historia z przeglądarki).
    const zapisane = ((byl?.wiadomosci as { rola: string; tekst: string; karty?: string[] }[] | null) ?? []);
    const pytanie = d.historia[d.historia.length - 1];
    const wiadomosci = [
      ...(zapisane.length ? zapisane : d.historia.slice(0, -1).map((w) => ({ rola: w.rola, tekst: maskuj(w.tekst) }))),
      { rola: "klient", tekst: maskuj(pytanie?.tekst ?? "") },
      { rola: "doradca", tekst: maskuj(d.odpowiedz), ...(d.karty.length ? { karty: d.karty } : {}) },
    ].slice(-60);
    const zn = [...new Set([...((byl?.znaczniki as string[] | null) ?? []), ...d.znaczniki])];
    const bw = [...new Set([...((byl?.bez_wynikow as string[] | null) ?? []), ...d.bezWynikow])].slice(0, 20);
    const { error } = await sb.from("asystent_rozmowy").upsert({
      id: d.id,
      zaktualizowano: new Date().toISOString(),
      urzadzenie: d.urzadzenie,
      strona: d.strona.slice(0, 200),
      grupa: d.grupa,
      wiadomosci,
      znaczniki: zn,
      bez_wynikow: bw,
      tokeny_we: (Number(byl?.tokeny_we) || 0) + d.zuzycie.we + d.zuzycie.zapisCache + d.zuzycie.odczytCache,
      tokeny_wy: (Number(byl?.tokeny_wy) || 0) + d.zuzycie.wy,
      koszt_usd: (Number(byl?.koszt_usd) || 0) + kosztUsd(d.zuzycie),
      ...(byl ? {} : { sprawdzone: false }),
    });
    if (error) console.error("[asystent] zapis rozmowy:", error.message);
  } catch (e) {
    console.error("[asystent] zapis rozmowy:", e instanceof Error ? e.message : e);
  }
}
