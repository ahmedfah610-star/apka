import { czyDamski, hash36, HUE, kategoriaIWiek, kluczScalania, mapujOferte, nazwaBezRozmiarow, szczegoly, WIEK_LABEL } from "@/lib/allegroImport";
import { KLUCZ_RAPORTU, wszystkieAktywne } from "@/lib/allegroStany";
import { ladnaNazwa } from "@/lib/nazwa";
import { porownajRozmiary } from "@/lib/rozmiary";
import { sbService } from "@/lib/supabase";
import { powiadomOOdblokowaniu } from "@/lib/restock";
import { BAZA_URL } from "@/lib/seo";
import { indeksZdjec, tenSamProdukt } from "@/lib/tenSamProdukt";
import { pominieteOferty, dodajDoSprawdzenia, pewneDopasowanie, usunZeSprawdzenia, zdjeciaDoPodgladu, zdjeciaProduktu, type WpisDoSprawdzenia } from "@/lib/watpliwe";
import { dodajRozdzielone } from "@/lib/rozdzieloneProdukty";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";

/* eslint-disable @typescript-eslint/no-explicit-any */

// „Pobierz nowe z Allegro": bez kasowania i bez pobierania wszystkiego od nowa.
// 1) lista aktywnych ofert vs. oferty już powiązane ze sklepem → kandydaci,
// 2) kandydaci porcjami: szczegóły oferty → jest już w sklepie? (powiąż / dołóż rozmiar)
//    : nowy produkt (wstaw). Istniejących produktów nie zmieniamy poza dołożeniem
//    brakującego rozmiaru; niejednoznaczne przypadki zostają do sprawdzenia ręcznie.

export interface Kandydat { id: string; nazwa: string }
export type WynikOferty = {
  oferta: string;
  nazwa: string;
  wynik: "dodany" | "nowy-rozmiar" | "brak-rozmiaru" | "jest" | "do-sprawdzenia" | "blad";
  produkt?: string;
  rozmiar?: string | null;
  info?: string;
};

async function strony<T>(zapytanie: (od: number, doo: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const wynik: T[] = [];
  for (let od = 0; od < 50000; od += 1000) {
    const { data, error } = await zapytanie(od, od + 999);
    if (error) throw new Error(error.message);
    wynik.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return wynik;
}

/** Aktywne oferty (bez damskich), których sklep jeszcze nie ma powiązanych z produktem. */
export async function kandydaciDoPobrania(): Promise<{ aktywne: number; kandydaci: Kandydat[] }> {
  const sb = sbService();
  if (!sb) throw new Error("Brak bazy.");
  const oferty = (await wszystkieAktywne()).filter((o) => !czyDamski(String(o.name ?? "")));
  const ids = new Set((await strony<{ id: string }>((od, doo) => sb.from("produkty").select("id").order("id").range(od, doo))).map((p) => p.id));
  const powiazane = new Set(
    (await strony<{ oferta_id: string; produkt_id: string | null }>((od, doo) => sb.from("allegro_oferty").select("oferta_id, produkt_id").order("oferta_id").range(od, doo)))
      .filter((p) => p.produkt_id && ids.has(p.produkt_id))
      .map((p) => p.oferta_id),
  );
  // Oferty usunięte z „Do sprawdzenia” przyciskiem „Usuń z listy” — nie wracają jako nowe.
  const pominiete = await pominieteOferty(sb);
  return {
    aktywne: oferty.length,
    kandydaci: oferty.filter((o) => !powiazane.has(o.id) && !pominiete.has(o.id)).map((o) => ({ id: o.id, nazwa: String(o.name ?? "") })),
  };
}

/** Przetwarza porcję ofert (do ~15, mieści się w limicie funkcji). */
export async function pobierzPorcje(
  idOfert: string[],
  opcje: { dokladajRozmiary?: boolean; noweProdukty?: string[] } = {},
): Promise<WynikOferty[]> {
  const sb = sbService();
  if (!sb) throw new Error("Brak bazy.");
  // Istniejących produktów domyślnie NIE ruszamy. Rozmiary dokładamy tylko do produktów
  // dodanych w tym samym pobieraniu (kolejne rozmiary nowości) albo gdy admin to zaznaczy.
  const noweTeraz = new Set(opcje.noweProdukty ?? []);
  const wolnoDokladac = (pid: string) => !!opcje.dokladajRozmiary || noweTeraz.has(pid);

  // Indeks produktów sklepu do dopasowania (ten sam klucz co przy imporcie/synchronizacji).
  // Dubel scalony w panelu (Duble) prowadzi do produktu, który został — oferta trafia tam, nie do ukrytego dubla.
  const produkty = (
    await strony<any>((od, doo) => sb.from("produkty").select("id, nazwa, kolor, cena, opis, rozmiary, zdjecia, zdjecie, ukryty, scalony:poprawki->>scalonyDo").like("id", "al-%").order("id").range(od, doo))
  ).map((p) => (p.scalony ? { ...p, id: p.scalony } : p));
  // Ten sam kolor + to samo zdjęcie główne = ta sama rzecz (także przy innej nazwie/cenie) — nie tworzymy dubla.
  const indeks = indeksZdjec(produkty.filter((p) => !p.ukryty || p.scalony));
  const poKluczu = new Map<string, any[]>();
  const poNazwie = new Map<string, any[]>();
  const dodaj = (m: Map<string, any[]>, k: string, p: any) => (m.get(k) ?? []).some((x) => x.id === p.id) || m.set(k, [...(m.get(k) ?? []), p]);
  for (const p of produkty) {
    const k = kluczScalania(p);
    dodaj(poKluczu, k, p);
    dodaj(poNazwie, k.split("|").slice(0, 2).join("|"), p);
  }
  const jedenZ = (kandydaci: any[] | undefined, rozmiar: string | null): any | null | "wiele" => {
    if (!kandydaci?.length) return null;
    if (kandydaci.length === 1) return kandydaci[0];
    const zRozmiarem = rozmiar ? kandydaci.filter((p) => (p.rozmiary ?? []).map(String).includes(rozmiar)) : [];
    return zRozmiarem.length === 1 ? zRozmiarem[0] : "wiele";
  };

  // Szczegóły ofert równolegle (po 4), zapisy po kolei — dwa rozmiary nowego produktu w jednej porcji nie zdublują go.
  const szczeg: { id: string; det?: any; blad?: string }[] = [];
  for (let i = 0; i < idOfert.length; i += 4) {
    szczeg.push(
      ...(await Promise.all(
        idOfert.slice(i, i + 4).map(async (id) => {
          try {
            return { id, det: await szczegoly(id) };
          } catch (e) {
            return { id, blad: e instanceof Error ? e.message.slice(0, 160) : "błąd pobierania" };
          }
        }),
      )),
    );
  }

  const wyniki: WynikOferty[] = [];
  const doSprawdzenia: Omit<WpisDoSprawdzenia, "czas">[] = [];
  for (const { id, det, blad } of szczeg) {
    if (!det) {
      wyniki.push({ oferta: id, nazwa: "", wynik: "blad", info: blad });
      continue;
    }
    const nazwaOferty = String(det?.name ?? "");
    try {
      if (czyDamski(nazwaOferty)) continue;
      const m = mapujOferte({ ...det, id: det?.id ?? id, name: nazwaOferty });
      const w = m.wiersz;
      const klucz = kluczScalania(w);
      const zKlucza = jedenZ(poKluczu.get(klucz), m.rozmiar);
      const zNazwy = zKlucza ? null : jedenZ(poNazwie.get(klucz.split("|").slice(0, 2).join("|")), m.rozmiar);
      const dopasowany = zKlucza && zKlucza !== "wiele" ? zKlucza : zNazwy && zNazwy !== "wiele" ? zNazwy : null;
      const opisRozmiaru = m.rozmiar ? (w.opis_rozmiary as Record<string, string> | null)?.[m.rozmiar] : undefined;
      const powiaz = (produktId: string) =>
        sb.from("allegro_oferty").upsert(
          { oferta_id: id, produkt_id: produktId, rozmiar: m.rozmiar, nazwa: nazwaOferty.slice(0, 200), sprawdzono: new Date().toISOString() },
          { onConflict: "oferta_id" },
        );

      // Produkt już jest: powiązujemy ofertę; brakujący rozmiar dokładamy tylko, gdy wolno.
      const istniejacy = async (pid: string) => {
        const brak = m.rozmiar ? !(await maRozmiar(sb, pid, m.rozmiar)) : false;
        const dolozony = brak && wolnoDokladac(pid) ? await dolozRozmiar(sb, pid, m.rozmiar, m.sztuk, opisRozmiaru) : false;
        // Produkt dodany w tym pobieraniu: kategoria/wiek z PEŁNEJ listy rozmiarów (np. 80–104 to już
        // „dziewczynki", nie „niemowlęta" jak po pierwszym rozmiarze). Starych produktów nie przeliczamy.
        if (dolozony && noweTeraz.has(pid)) await przeliczKategorie(sb, pid, det);
        await powiaz(pid);
        wyniki.push({
          oferta: id,
          nazwa: nazwaOferty,
          wynik: dolozony ? "nowy-rozmiar" : brak ? "brak-rozmiaru" : "jest",
          produkt: pid,
          rozmiar: m.rozmiar,
        });
      };
      // Dopasowanie po tytule, kolorze i cenie potwierdzamy zdjęciem — bez wspólnego zdjęcia
      // to może być inna rzecz o tym samym tytule (tak powstawały pomieszane kamizelki).
      const wDoSprawdzenia = (kandydaci: string[], powod: string) => {
        doSprawdzenia.push({ oferta: id, nazwa: nazwaOferty, rozmiar: m.rozmiar, cena: Number(w.cena) || null, zdjecia: zdjeciaDoPodgladu(w as any), kandydaci, powod });
        wyniki.push({ oferta: id, nazwa: nazwaOferty, wynik: "do-sprawdzenia", rozmiar: m.rozmiar, info: powod });
      };
      const potwierdzony = async (pid: string) => {
        const zp = await zdjeciaProduktu(sb, pid);
        return !!zp && (await pewneDopasowanie(w as any, zp));
      };
      if (!dopasowany) {
        const ten = await tenSamProdukt({ nazwa: w.nazwa, kolor: w.kolor, zdjecia: w.zdjecia as string[], zdjecie: w.zdjecie as string }, indeks);
        if (ten) {
          await istniejacy(ten);
          continue;
        }
      }
      if (dopasowany) {
        if (await potwierdzony(String(dopasowany.id))) await istniejacy(String(dopasowany.id));
        else wDoSprawdzenia([String(dopasowany.id)], "ten sam tytuł, kolor i cena, ale inne zdjęcia — sprawdź, czy to ta sama rzecz");
        continue;
      }
      if (zKlucza === "wiele" || zNazwy === "wiele") {
        // Kilka podobnych produktów — nie zgadujemy (mógłby powstać duplikat).
        const kand = [...(poKluczu.get(klucz) ?? []), ...(poNazwie.get(klucz.split("|").slice(0, 2).join("|")) ?? [])].map((p) => String(p.id));
        wDoSprawdzenia([...new Set(kand)].slice(0, 6), "kilka podobnych produktów w sklepie — wybierz właściwy");
        continue;
      }

      // Nowy produkt — id jak przy scalaniu (kolejne rozmiary tego samego produktu trafią do niego).
      const idProduktu = "al-m-" + hash36(klucz);
      const { data: juz } = await sb.from("produkty").select("id").eq("id", idProduktu).maybeSingle();
      if (juz) {
        if (await potwierdzony(idProduktu)) await istniejacy(idProduktu);
        else wDoSprawdzenia([idProduktu], "ten sam tytuł, kolor i cena, ale inne zdjęcia — sprawdź, czy to ta sama rzecz");
        continue;
      }
      const nowy = {
        id: idProduktu,
        allegro_id: idProduktu.slice(3),
        nazwa: ladnaNazwa(nazwaBezRozmiarow(String(w.nazwa ?? ""))) || String(w.nazwa ?? nazwaOferty),
        cena: w.cena,
        kategoria: w.kategoria,
        wiek: w.wiek,
        wiek_label: w.wiek_label,
        badge: null,
        rozmiary: w.rozmiary,
        kolor: w.kolor,
        zdjecie: w.zdjecie,
        zdjecia: w.zdjecia,
        opis: w.opis,
        opis_html: w.opis_html,
        opis_rozmiary: w.opis_rozmiary,
        stan: w.stan,
        stan_rozmiary: w.stan_rozmiary,
        ukryty: false,
        hue: w.hue,
      };
      const { error } = await sb.from("produkty").insert(nowy);
      if (error) throw new Error(error.message);
      await powiaz(idProduktu);
      // Ten sam produkt mógł już kiedyś być w sklepie (id z nazwy/koloru) i ktoś czeka na powiadomienie.
      await powiadomCzekajacych(sb, idProduktu, String(nowy.nazwa), 0, null, Number(nowy.stan) || 0, (nowy.stan_rozmiary as Record<string, number> | null) ?? null);
      // Kolejne oferty tej porcji mogą być innymi rozmiarami tego produktu.
      const wpis = { id: idProduktu, nazwa: w.nazwa, kolor: w.kolor, cena: w.cena, opis: w.opis, rozmiary: w.rozmiary };
      dodaj(poKluczu, klucz, wpis);
      for (const [k, v] of indeksZdjec([{ id: idProduktu, nazwa: String(w.nazwa ?? ""), kolor: (w.kolor as string) ?? null, zdjecia: w.zdjecia as string[] }]).poPliku) indeks.poPliku.set(k, v);
      noweTeraz.add(idProduktu);
      wyniki.push({ oferta: id, nazwa: nazwaOferty, wynik: "dodany", produkt: idProduktu, rozmiar: m.rozmiar });
    } catch (e) {
      wyniki.push({ oferta: id, nazwa: nazwaOferty, wynik: "blad", info: e instanceof Error ? e.message.slice(0, 160) : "błąd" });
    }
  }
  await dodajDoSprawdzenia(sb, doSprawdzenia);
  return wyniki;
}

// ── Decyzje z panelu „Do sprawdzenia” ─────────────────────────────────────

export type WynikDecyzji = { ok: boolean; produkt?: string; blad?: string };

/** Oferta to TEN SAM produkt co `produktId`: powiązanie + brakujący rozmiar. */
export async function decyzjaTenSam(ofertaId: string, produktIdWybrany: string): Promise<WynikDecyzji> {
  const sb = sbService();
  if (!sb) return { ok: false, blad: "Brak bazy." };
  const { data: p } = await sb.from("produkty").select("id, ukryty, scalony:poprawki->>scalonyDo").eq("id", produktIdWybrany).maybeSingle();
  if (!p) return { ok: false, blad: "Nie ma takiego produktu." };
  // Scalony dubel (ukryty) — oferta trafia do karty, do której go scalono.
  const produktId = p.ukryty && p.scalony ? String(p.scalony) : produktIdWybrany;
  const det = await szczegoly(ofertaId);
  const m = mapujOferte({ ...det, id: det?.id ?? ofertaId, name: String(det?.name ?? "") });
  const opisRozmiaru = m.rozmiar ? (m.wiersz.opis_rozmiary as Record<string, string> | null)?.[m.rozmiar] : undefined;
  if (m.rozmiar && !(await maRozmiar(sb, produktId, m.rozmiar))) await dolozRozmiar(sb, produktId, m.rozmiar, m.sztuk, opisRozmiaru);
  const { error } = await sb.from("allegro_oferty").upsert(
    { oferta_id: ofertaId, produkt_id: produktId, rozmiar: m.rozmiar, nazwa: String(det?.name ?? "").slice(0, 200), sprawdzono: new Date().toISOString() },
    { onConflict: "oferta_id" },
  );
  if (error) return { ok: false, blad: error.message };
  await usunZeSprawdzenia(sb, [ofertaId]);
  odswiezPoZmianieStanu([produktId]);
  return { ok: true, produkt: produktId };
}

/** Oferta to INNY produkt (mimo tego samego tytułu): osobny produkt, zapamiętany jako rozdzielony. */
export async function decyzjaInny(ofertaId: string): Promise<WynikDecyzji> {
  const sb = sbService();
  if (!sb) return { ok: false, blad: "Brak bazy." };
  const det = await szczegoly(ofertaId);
  const nazwaOferty = String(det?.name ?? "");
  const m = mapujOferte({ ...det, id: det?.id ?? ofertaId, name: nazwaOferty });
  const w = m.wiersz;
  // Własne ID (nie z tytułu) — inaczej trafiłby do produktu-bliźniaka o tym samym tytule.
  const id = "al-m-" + hash36(`oferta|${ofertaId}`);
  const { data: juz } = await sb.from("produkty").select("id").eq("id", id).maybeSingle();
  if (!juz) {
    const { error } = await sb.from("produkty").insert({
      id,
      allegro_id: id.slice(3),
      nazwa: ladnaNazwa(nazwaBezRozmiarow(String(w.nazwa ?? ""))) || String(w.nazwa ?? nazwaOferty),
      cena: w.cena,
      kategoria: w.kategoria,
      wiek: w.wiek,
      wiek_label: w.wiek_label,
      badge: null,
      rozmiary: w.rozmiary,
      kolor: w.kolor,
      zdjecie: w.zdjecie,
      zdjecia: w.zdjecia,
      opis: w.opis,
      opis_html: w.opis_html,
      opis_rozmiary: w.opis_rozmiary,
      stan: w.stan,
      stan_rozmiary: w.stan_rozmiary,
      ukryty: false,
      hue: w.hue,
    });
    if (error) return { ok: false, blad: error.message };
  }
  const { error } = await sb.from("allegro_oferty").upsert(
    { oferta_id: ofertaId, produkt_id: id, rozmiar: m.rozmiar, nazwa: nazwaOferty.slice(0, 200), sprawdzono: new Date().toISOString() },
    { onConflict: "oferta_id" },
  );
  if (error) return { ok: false, blad: error.message };
  await dodajRozdzielone(sb, [id]);
  await usunZeSprawdzenia(sb, [ofertaId]);
  odswiezPoZmianieStanu([id]);
  return { ok: true, produkt: id };
}

async function przeliczKategorie(sb: any, produktId: string, det: any): Promise<void> {
  const { data: p } = await sb.from("produkty").select("nazwa, rozmiary, kategoria").eq("id", produktId).maybeSingle();
  if (!p) return;
  const { kategoria, wiek } = kategoriaIWiek(p.rozmiary ?? [], det, String(p.nazwa ?? ""), p.kategoria);
  if (kategoria === p.kategoria) return;
  await sb.from("produkty").update({ kategoria, wiek, wiek_label: WIEK_LABEL[wiek], hue: HUE[kategoria] }).eq("id", produktId);
}

async function maRozmiar(sb: any, produktId: string, rozmiar: string): Promise<boolean> {
  const { data } = await sb.from("produkty").select("rozmiary").eq("id", produktId).maybeSingle();
  return (data?.rozmiary ?? []).map(String).includes(rozmiar);
}

// Dokłada rozmiar, którego produkt jeszcze nie ma. Istniejących rozmiarów nie rusza
// (ich ilości ustawia codzienna synchronizacja). true = coś dołożono.
async function dolozRozmiar(sb: any, produktId: string, rozmiar: string | null, sztuk: number, opisHtml?: string): Promise<boolean> {
  if (!rozmiar) return false;
  const { data: p } = await sb.from("produkty").select("nazwa, stan, rozmiary, stan_rozmiary, opis_rozmiary").eq("id", produktId).maybeSingle();
  if (!p || (p.rozmiary ?? []).map(String).includes(rozmiar)) return false;
  const sr: Record<string, number> = { ...(p.stan_rozmiary ?? {}), [rozmiar]: Math.max(0, Math.floor(sztuk) || 0) };
  const opisy = { ...(p.opis_rozmiary ?? {}) };
  if (opisHtml && !opisy[rozmiar]) opisy[rozmiar] = opisHtml;
  const stan = Object.values(sr).reduce((s, v) => s + (Number(v) || 0), 0);
  const { error } = await sb
    .from("produkty")
    .update({
      rozmiary: [...(p.rozmiary ?? []), rozmiar].sort(porownajRozmiary),
      stan_rozmiary: sr,
      stan,
      opis_rozmiary: Object.keys(opisy).length ? opisy : null,
    })
    .eq("id", produktId);
  if (error) return false;
  // Rozmiar wrócił jako nowa oferta na Allegro — maile „znów dostępne" do czekających.
  await powiadomCzekajacych(sb, produktId, String(p.nazwa ?? "Produkt"), p.stan ?? null, p.stan_rozmiary ?? null, stan, sr);
  return true;
}

async function powiadomCzekajacych(
  sb: any,
  produktId: string,
  nazwa: string,
  stareStan: number | null,
  stareSr: Record<string, number> | null,
  noweStan: number,
  noweSr: Record<string, number> | null,
): Promise<void> {
  try {
    await powiadomOOdblokowaniu(sb, produktId, nazwa, BAZA_URL, stareStan, stareSr, noweStan, noweSr);
  } catch {
    /* mail nie blokuje pobierania ofert */
  }
}

/**
 * Licznik „Oferty z Allegro, których nie ma w sklepie" (Pulpit) pochodzi z raportu ostatniej
 * synchronizacji. Po sprawdzeniu / pobraniu nowych ofert poprawiamy go od razu, żeby Pulpit
 * nie pokazywał nieaktualnej liczby do następnej synchronizacji.
 */
export async function odswiezLicznikNowych(opcje: { kandydaci?: Kandydat[]; rozwiazane?: string[] }): Promise<void> {
  const sb = sbService();
  if (!sb) return;
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_RAPORTU).maybeSingle();
  const r = data?.wartosc as { niedopasowane?: number; niedopasowaneLista?: { oferta: string; nazwa: string; rozmiar: string | null }[] } | null;
  if (!r || typeof r !== "object") return;
  const lista = Array.isArray(r.niedopasowaneLista) ? r.niedopasowaneLista : [];
  let nowy: typeof r;
  if (opcje.kandydaci) {
    const rozmiary = new Map(lista.map((o) => [o.oferta, o.rozmiar]));
    nowy = {
      ...r,
      niedopasowane: opcje.kandydaci.length,
      niedopasowaneLista: opcje.kandydaci.slice(0, 40).map((k) => ({ oferta: k.id, nazwa: k.nazwa, rozmiar: rozmiary.get(k.id) ?? null })),
    };
  } else {
    const zalatwione = new Set(opcje.rozwiazane ?? []);
    if (!zalatwione.size) return;
    nowy = { ...r, niedopasowane: Math.max(0, (Number(r.niedopasowane) || 0) - zalatwione.size), niedopasowaneLista: lista.filter((o) => !zalatwione.has(o.oferta)) };
  }
  await sb.from("ustawienia").update({ wartosc: nowy, zaktualizowano: new Date().toISOString() }).eq("klucz", KLUCZ_RAPORTU);
}
