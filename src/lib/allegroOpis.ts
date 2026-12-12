import { mapujOferte, szczegoly } from "@/lib/allegroImport";
import { opisBledu } from "@/lib/bledyAllegro";

// „Pobierz opis z Allegro” (panel → Edytuj produkt): aktualny opis z ofert Allegro powiązanych
// z produktem — opis główny i opis każdego rozmiaru. Zdjęcia, stany i ceny zostają bez zmian.
// Poprawki opisu z panelu dla pobranych rozmiarów są usuwane (inaczej przykrywałyby nowy opis).

type Sb = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export type OfertaRaport = { oferta: string; rozmiar: string | null; ok: boolean; blad?: string };
export type WynikOpisu =
  | { ok: true; oferty: number; rozmiary: string[]; glowny: boolean; bledy: string[]; zmienione: string[]; raport: OfertaRaport[] }
  | { ok: false; blad: string; raport?: OfertaRaport[] };

type Pobrany = { rozmiar: string | null; opis: string | null; html: string | null };

/** Nowe kolumny opisu + poprawki po pobraniu (czysta funkcja — testowalna bez bazy i Allegro). */
export function polaczOpisy(
  istn: { opis_rozmiary?: Record<string, string> | null; poprawki?: Record<string, unknown> | null },
  pobrane: Pobrany[],
): { zmiany: Record<string, unknown>; rozmiary: string[]; glowny: boolean } {
  const zHtml = pobrane.filter((p) => p.html && p.html.trim());
  const rozmiaroweNowe: Record<string, string> = {};
  for (const p of zHtml) if (p.rozmiar) rozmiaroweNowe[p.rozmiar] = p.html!;
  const rozmiary = Object.keys(rozmiaroweNowe).sort((a, b) => a.localeCompare(b, "pl", { numeric: true }));
  // Opis główny: z oferty najmniejszego rozmiaru (jak przy imporcie), a bez rozmiarów — z pierwszej.
  const glownaOferta = rozmiary.length ? zHtml.find((p) => p.rozmiar === rozmiary[0]) : zHtml[0];

  const zmiany: Record<string, unknown> = {};
  if (glownaOferta) {
    zmiany.opis_html = glownaOferta.html;
    if (glownaOferta.opis) zmiany.opis = glownaOferta.opis;
  }
  if (rozmiary.length) zmiany.opis_rozmiary = { ...(istn.opis_rozmiary ?? {}), ...rozmiaroweNowe };

  // Poprawki opisu z panelu dla pobranych części znikają — reszta poprawek (nazwa, kolor…) zostaje.
  const pop: Record<string, unknown> = { ...(istn.poprawki ?? {}) };
  let zmienionePoprawki = false;
  if (glownaOferta && "opisHtml" in pop) {
    delete pop.opisHtml;
    zmienionePoprawki = true;
  }
  if (rozmiary.length && pop.opisRozmiary && typeof pop.opisRozmiary === "object") {
    const r = { ...(pop.opisRozmiary as Record<string, string>) };
    for (const k of rozmiary) delete r[k];
    if (Object.keys(r).length) pop.opisRozmiary = r;
    else delete pop.opisRozmiary;
    zmienionePoprawki = true;
  }
  if (zmienionePoprawki) zmiany.poprawki = Object.keys(pop).length ? pop : null;

  return { zmiany, rozmiary, glowny: !!glownaOferta };
}

export async function pobierzOpisZAllegro(sb: Sb, produktId: string): Promise<WynikOpisu> {
  const { data: oferty, error } = await sb.from("allegro_oferty").select("oferta_id, rozmiar").eq("produkt_id", produktId).limit(30);
  if (error) return { ok: false, blad: error.message };
  if (!oferty?.length) return { ok: false, blad: "Ten produkt nie jest powiązany z żadną ofertą Allegro." };

  const pobrane: Pobrany[] = [];
  const bledy: string[] = [];
  const raport: OfertaRaport[] = [];
  for (const o of oferty as { oferta_id: string; rozmiar: string | null }[]) {
    try {
      const det = await szczegoly(o.oferta_id);
      const m = mapujOferte({ ...det, id: det?.id ?? o.oferta_id });
      const html = (m.wiersz.opis_html as string | null) ?? null;
      pobrane.push({ rozmiar: m.rozmiar ?? o.rozmiar ?? null, opis: (m.wiersz.opis as string | null) ?? null, html });
      raport.push({ oferta: o.oferta_id, rozmiar: m.rozmiar ?? o.rozmiar ?? null, ok: !!html?.trim(), blad: html?.trim() ? undefined : "oferta bez opisu" });
    } catch (e) {
      bledy.push(o.oferta_id);
      const blad = e instanceof Error ? opisBledu(e.message) : "nieznany błąd";
      raport.push({ oferta: o.oferta_id, rozmiar: o.rozmiar, ok: false, blad });
      console.error(`[allegro-opis] ${produktId}: oferta ${o.oferta_id} — ${blad}`);
    }
  }
  if (!pobrane.some((p) => p.html)) {
    return {
      ok: false,
      raport,
      blad: bledy.length
        ? `Nie udało się pobrać ofert z Allegro: ${raport.find((r) => r.blad)?.blad ?? "błąd"}`
        : "Oferty na Allegro nie mają opisu.",
    };
  }

  const { data: istn } = await sb.from("produkty").select("opis, opis_html, opis_rozmiary, poprawki").eq("id", produktId).maybeSingle();
  const { zmiany, rozmiary, glowny } = polaczOpisy(istn ?? {}, pobrane);
  const zmienione = coSieZmienia(istn ?? {}, zmiany, rozmiary);
  // Zanim nadpiszemy — kopia dotychczasowego opisu (panel: „Przywróć poprzedni opis”).
  if (istn && zmienione.length) await zapiszKopie(sb, produktId, istn);
  const { error: e2 } = await sb.from("produkty").update(zmiany).eq("id", produktId);
  if (e2) return { ok: false, blad: e2.message, raport };
  return { ok: true, oferty: pobrane.length, rozmiary, glowny, bledy, zmienione, raport };
}

/** Które części opisu faktycznie się zmienią w sklepie (nowa treść albo zdjęta poprawka z panelu). */
export function coSieZmienia(
  istn: { opis_html?: string | null; opis_rozmiary?: Record<string, string> | null; poprawki?: Record<string, unknown> | null },
  zmiany: Record<string, unknown>,
  rozmiary: string[],
): string[] {
  const norm = (h: unknown) => String(h ?? "").replace(/\s+/g, " ").trim();
  const pop = istn.poprawki ?? {};
  const popR = (pop.opisRozmiary as Record<string, string> | undefined) ?? {};
  const wynik: string[] = [];
  if ("opis_html" in zmiany && (norm(zmiany.opis_html) !== norm(istn.opis_html) || "opisHtml" in pop)) wynik.push("opis główny");
  const noweR = (zmiany.opis_rozmiary as Record<string, string> | undefined) ?? {};
  for (const r of rozmiary) if (norm(noweR[r]) !== norm(istn.opis_rozmiary?.[r]) || r in popR) wynik.push(`rozmiar ${r}`);
  return wynik;
}

/* ---------- Kopia opisu sprzed pobrania z Allegro (jedna na produkt, nadpisywana) ---------- */

export const kluczKopii = (id: string) => `opis_kopia:${id}`;
type Stan = { opis?: string | null; opis_html?: string | null; opis_rozmiary?: Record<string, string> | null; poprawki?: Record<string, unknown> | null };
export type KopiaOpisu = { opis: string | null; opis_html: string | null; opis_rozmiary: Record<string, string> | null; opisHtml?: unknown; opisRozmiary?: unknown };

const doKopii = (s: Stan): KopiaOpisu => ({
  opis: s.opis ?? null,
  opis_html: s.opis_html ?? null,
  opis_rozmiary: s.opis_rozmiary ?? null,
  ...(s.poprawki && "opisHtml" in s.poprawki ? { opisHtml: s.poprawki.opisHtml } : {}),
  ...(s.poprawki && "opisRozmiary" in s.poprawki ? { opisRozmiary: s.poprawki.opisRozmiary } : {}),
});

async function zapiszKopie(sb: Sb, id: string, s: Stan) {
  await sb.from("ustawienia").upsert({ klucz: kluczKopii(id), wartosc: doKopii(s), zaktualizowano: new Date().toISOString() });
}

export async function kopiaOpisu(sb: Sb, id: string): Promise<{ czas: string } | null> {
  const { data } = await sb.from("ustawienia").select("zaktualizowano").eq("klucz", kluczKopii(id)).maybeSingle();
  return data ? { czas: String(data.zaktualizowano) } : null;
}

/** Zmiany produktu przywracające kopię (czysta funkcja — testowalna). Poprawki opisu z panelu wracają, reszta poprawek bez zmian. */
export function zmianyPrzywrocenia(k: KopiaOpisu, poprawki: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const pop: Record<string, unknown> = { ...(poprawki ?? {}) };
  delete pop.opisHtml;
  delete pop.opisRozmiary;
  if (k.opisHtml !== undefined) pop.opisHtml = k.opisHtml;
  if (k.opisRozmiary !== undefined) pop.opisRozmiary = k.opisRozmiary;
  return { opis: k.opis, opis_html: k.opis_html, opis_rozmiary: k.opis_rozmiary, poprawki: Object.keys(pop).length ? pop : null };
}

/** Przywraca opis sprzed ostatniego pobrania z Allegro; obecny opis staje się kopią (można cofnąć cofnięcie). */
export async function przywrocOpis(sb: Sb, id: string): Promise<{ ok: boolean; blad?: string }> {
  const { data: k } = await sb.from("ustawienia").select("wartosc").eq("klucz", kluczKopii(id)).maybeSingle();
  if (!k?.wartosc) return { ok: false, blad: "Brak zapisanej kopii opisu dla tego produktu." };
  const { data: istn } = await sb.from("produkty").select("opis, opis_html, opis_rozmiary, poprawki").eq("id", id).maybeSingle();
  if (!istn) return { ok: false, blad: "Nie ma takiego produktu." };
  const { error } = await sb.from("produkty").update(zmianyPrzywrocenia(k.wartosc as KopiaOpisu, istn.poprawki)).eq("id", id);
  if (error) return { ok: false, blad: error.message };
  await zapiszKopie(sb, id, istn);
  return { ok: true };
}
