import { hash36, kategoriaIWiek, WIEK_LABEL } from "@/lib/allegroImport";
import { porownajRozmiary } from "@/lib/rozmiary";
import type { Kategoria } from "@/data/produkty";
import { KLUCZ_ROZDZIELONYCH, rozdzieloneId } from "@/lib/rozdzieloneProdukty";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Rozdzielanie pomieszanych produktów: gdy pod jednym produktem są różne rzeczy (ten sam tytuł,
// kolor i cena na Allegro, a inny wzór), wybrane rozmiary przechodzą do osobnego produktu.
// Powiązanie oferta Allegro → produkt (allegro_oferty) jest przepinane, więc stany dalej się
// synchronizują. Rozdzielone produkty są zapamiętane (ustawienia → rozdzielone_produkty) i scalanie
// przy imporcie z Allegro ich nie przebudowuje — inaczej skleiłoby je z powrotem.


export type Odlaczenie = {
  produkt: string; // id pomieszanego produktu
  rozmiary: string[]; // rozmiary, które należą do INNEJ rzeczy
  nazwa: string; // nazwa nowego produktu (co to naprawdę jest)
  kolor?: string;
  zdjecia: string[]; // pełne adresy zdjęć nowego produktu (z galerii albo z opisu tego rozmiaru)
};

/** Id nowego produktu — stałe dla tego samego odłączenia (naprawa może się uruchomić kilka razy). */
export const idOdlaczonego = (o: Pick<Odlaczenie, "produkt" | "rozmiary">) => "al-m-" + hash36(`${o.produkt}|${[...o.rozmiary].sort().join(",")}`);

const bez = <T,>(m: Record<string, T> | null | undefined, klucze: string[]) =>
  m ? Object.fromEntries(Object.entries(m).filter(([k]) => !klucze.includes(k))) : null;
const tylko = <T,>(m: Record<string, T> | null | undefined, klucze: string[]) =>
  m ? Object.fromEntries(Object.entries(m).filter(([k]) => klucze.includes(k))) : null;
const pusteNaNull = <T,>(m: Record<string, T> | null) => (m && Object.keys(m).length ? m : null);
const suma = (m: Record<string, number> | null) => Object.values(m ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);
// To samo zdjęcie bywa w różnych rozmiarach (original / s720) — porównujemy po nazwie pliku.
const plik = (u: string) => u.split("/").pop() ?? u;


async function zapamietaj(sb: any, nowe: string[]): Promise<void> {
  const ids = await rozdzieloneId(sb);
  for (const id of nowe) ids.add(id);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_ROZDZIELONYCH, wartosc: { ids: [...ids].sort() }, zaktualizowano: new Date().toISOString() });
}

export type WynikOdlaczenia = { ok: boolean; produkt: string; nowyId?: string; juzZrobione?: boolean; blad?: string };

export async function odlaczRozmiary(sb: any, o: Odlaczenie): Promise<WynikOdlaczenia> {
  const nowyId = idOdlaczonego(o);
  const { data: zrodlo, error } = await sb.from("produkty").select("*").eq("id", o.produkt).maybeSingle();
  if (error || !zrodlo) return { ok: false, produkt: o.produkt, blad: error?.message ?? "Nie ma takiego produktu." };

  const { data: jest } = await sb.from("produkty").select("id").eq("id", nowyId).maybeSingle();
  const rozmZrodla: string[] = (zrodlo.rozmiary ?? []).map(String);
  const doPrzeniesienia = o.rozmiary.filter((r) => rozmZrodla.includes(r));
  if (jest && !doPrzeniesienia.length) return { ok: true, produkt: o.produkt, nowyId, juzZrobione: true };
  if (!doPrzeniesienia.length) return { ok: false, produkt: o.produkt, blad: `Produkt nie ma rozmiarów ${o.rozmiary.join(", ")}.` };
  const zostaje = rozmZrodla.filter((r) => !doPrzeniesienia.includes(r));
  if (!zostaje.length) return { ok: false, produkt: o.produkt, blad: "Nie można odłączyć wszystkich rozmiarów." };
  if (!o.zdjecia.length) return { ok: false, produkt: o.produkt, blad: "Nowy produkt musi mieć zdjęcie." };

  const rozmiary = [...doPrzeniesienia].sort(porownajRozmiary);
  const opisy = pusteNaNull(tylko<string>(zrodlo.opis_rozmiary, rozmiary));
  const stanRozm = pusteNaNull(tylko<number>(zrodlo.stan_rozmiary, rozmiary));
  const { kategoria, wiek } = kategoriaIWiek(rozmiary, {}, o.nazwa, zrodlo.kategoria as Kategoria);
  const kolor = o.kolor ?? zrodlo.kolor ?? null;

  if (!jest) {
    const { error: e1 } = await sb.from("produkty").insert({
      id: nowyId,
      allegro_id: nowyId.slice(3),
      nazwa: o.nazwa,
      cena: zrodlo.cena,
      kategoria,
      wiek,
      wiek_label: WIEK_LABEL[wiek],
      badge: null,
      rozmiary,
      kolor,
      zdjecie: o.zdjecia[0],
      zdjecia: o.zdjecia,
      opis: zrodlo.opis ?? null,
      opis_html: (opisy && opisy[rozmiary[0]]) || zrodlo.opis_html || null,
      opis_rozmiary: opisy,
      stan: suma(stanRozm),
      stan_rozmiary: stanRozm,
      ukryty: zrodlo.ukryty === true,
      hue: zrodlo.hue,
      // Nazwa i kolor jako poprawki — przetrwają każdą aktualizację danych z Allegro.
      poprawki: { nazwa: o.nazwa, ...(o.kolor ? { kolor: o.kolor } : {}) },
    });
    if (e1) return { ok: false, produkt: o.produkt, blad: e1.message };
  }

  // Źródło: bez przeniesionych rozmiarów, ich opisów, stanów i zdjęć innej rzeczy.
  const przeniesione = new Set(o.zdjecia.map(plik));
  const zdjecia: string[] = (zrodlo.zdjecia ?? []).filter((z: string) => !przeniesione.has(plik(z)));
  const stanZrodla = pusteNaNull(bez<number>(zrodlo.stan_rozmiary, rozmiary));
  const poprawki = zrodlo.poprawki && typeof zrodlo.poprawki === "object" ? { ...zrodlo.poprawki } : null;
  if (poprawki?.opisRozmiary) poprawki.opisRozmiary = pusteNaNull(bez<string>(poprawki.opisRozmiary, rozmiary));
  const { error: e2 } = await sb
    .from("produkty")
    .update({
      rozmiary: zostaje,
      stan_rozmiary: stanZrodla,
      stan: suma(stanZrodla),
      opis_rozmiary: pusteNaNull(bez<string>(zrodlo.opis_rozmiary, rozmiary)),
      ...(zdjecia.length ? { zdjecia, zdjecie: zdjecia[0] } : {}),
      ...(poprawki ? { poprawki } : {}),
    })
    .eq("id", o.produkt);
  if (e2) return { ok: false, produkt: o.produkt, nowyId, blad: e2.message };

  // Oferty Allegro tych rozmiarów → nowy produkt (synchronizacja stanów idzie za nimi).
  for (const r of rozmiary) {
    await sb.from("allegro_oferty").update({ produkt_id: nowyId }).eq("produkt_id", o.produkt).eq("rozmiar", r);
  }
  await zapamietaj(sb, [o.produkt, nowyId]);
  return { ok: true, produkt: o.produkt, nowyId };
}
