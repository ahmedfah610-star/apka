import { aktualnyToken, allegroGet } from "@/lib/allegro";
import { czyDamski, kluczScalania, mapujOferte, szczegoly } from "@/lib/allegroImport";
import { porownajRozmiary } from "@/lib/rozmiary";
import { powiadomOOdblokowaniu } from "@/lib/restock";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { BAZA_URL } from "@/lib/seo";
import { sbService } from "@/lib/supabase";
import { indeksZdjec, tenSamProdukt, type IndeksZdjec } from "@/lib/tenSamProdukt";
import { wybierzCene } from "@/lib/cenaAllegro";
import { dodajDoSprawdzenia, pewneDopasowanie, zdjeciaDoPodgladu, zdjeciaProduktu, type WpisDoSprawdzenia } from "@/lib/watpliwe";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Codzienna synchronizacja stanów: ilość sztuk na Allegro → ilość w sklepie.
// Allegro jest źródłem prawdy dla ilości. Każda oferta (= zwykle jeden rozmiar) jest raz
// powiązana z produktem i rozmiarem w sklepie (tabela allegro_oferty); potem wystarczy
// sama lista ofert z ilościami (kilka zapytań), bez pobierania szczegółów.
// Bezpieczniki: niepełna lista ofert albo podejrzanie dużo zer → nic nie zmieniamy.

export const KLUCZ_RAPORTU = "allegro_stany";

export interface ZmianaStanu { produkt: string; nazwa: string; rozmiar: string | null; z: number; na: number }
export interface RaportStanow {
  czas: string;
  ok: boolean;
  zrodlo: string;
  czasMs: number;
  aktywneOferty: number;
  pominieteDamskie: number;
  powiazane: number;
  nowoPowiazane: number;
  doPowiazaniaZostalo: number;
  niedopasowane: number;
  niedopasowaneLista: { oferta: string; nazwa: string; rozmiar: string | null }[];
  zmienione: number;
  zmianyLista: ZmianaStanu[];
  bezPowiazania: number; // rozmiary w sklepie, dla których nie znaleziono oferty na Allegro
  ceny?: number; // produkty, którym cena zmieniła się na cenę z Allegro
  blad?: string;
}

interface OfertaLista { id: string; name?: string; stock?: { available?: number }; publication?: { status?: string }; sellingMode?: { price?: { amount?: string } } }
interface Powiazanie { oferta_id: string; produkt_id: string | null; rozmiar: string | null; nazwa: string | null; ostatni_stan: number | null; sprawdzono: string }

const ROZMIAR_BRAK = ""; // produkt bez rozmiarów — ilość trafia do `stan`
const PONOW_NIEDOPASOWANE_PO_DNIACH = 3;
const MAX_UDZIAL_ZER = 0.3; // więcej rozmiarów wyzerowanych naraz = coś nie tak po stronie Allegro/API

export async function wszystkieAktywne(): Promise<OfertaLista[]> {
  const wynik: OfertaLista[] = [];
  const limit = 1000;
  let razem: number | null = null;
  for (let offset = 0; offset < 20000; offset += limit) {
    const d = await allegroGet<{ offers?: OfertaLista[]; totalCount?: number }>(
      `/sale/offers?limit=${limit}&offset=${offset}&publication.status=ACTIVE`,
    );
    const partia = d.offers ?? [];
    if (typeof d.totalCount === "number") razem = d.totalCount;
    wynik.push(...partia);
    if (partia.length < limit) break;
  }
  // Ta sama oferta dwa razy albo mniej ofert niż Allegro deklaruje = lista niepewna.
  const unikalne = new Set(wynik.map((o) => o.id)).size;
  if (unikalne !== wynik.length || (razem !== null && unikalne < razem)) {
    throw new Error(`Niepełna lista ofert z Allegro (${unikalne} z ${razem ?? "?"}) — stany bez zmian.`);
  }
  return wynik;
}

// Równoległe pobieranie szczegółów z limitem czasu (plan Hobby: funkcja do 60 s).
async function poKolei<T, W>(elementy: T[], rownolegle: number, koniecCzasu: number, f: (e: T) => Promise<W>): Promise<W[]> {
  const wyniki: W[] = [];
  let i = 0;
  let koniec = false;
  const watek = async () => {
    while (!koniec && i < elementy.length && Date.now() < koniecCzasu) {
      const e = elementy[i++];
      const w = await f(e);
      if (!koniec) wyniki.push(w); // wynik spóźniony po terminie — pomijamy (dokończy następny przebieg)
    }
  };
  // Twardy termin: nie czekamy na zawieszone zapytania — reszta synchronizacji musi zdążyć przed limitem funkcji.
  const termin = new Promise<void>((r) => setTimeout(r, Math.max(0, koniecCzasu - Date.now()) + 1500));
  await Promise.race([Promise.all(Array.from({ length: rownolegle }, watek)), termin]);
  koniec = true;
  return [...wyniki];
}

export async function synchronizujStany(opcje: { zrodlo?: string; budzetMs?: number } = {}): Promise<RaportStanow> {
  const start = Date.now();
  const raport: RaportStanow = {
    czas: new Date().toISOString(),
    ok: false,
    zrodlo: opcje.zrodlo ?? "reczne",
    czasMs: 0,
    aktywneOferty: 0,
    pominieteDamskie: 0,
    powiazane: 0,
    nowoPowiazane: 0,
    doPowiazaniaZostalo: 0,
    niedopasowane: 0,
    niedopasowaneLista: [],
    zmienione: 0,
    zmianyLista: [],
    bezPowiazania: 0,
  };
  const sb = sbService();
  if (!sb) return { ...raport, blad: "Brak bazy." };

  const zakoncz = async (r: RaportStanow) => {
    r.czasMs = Date.now() - start;
    await sb.from("ustawienia").upsert({ klucz: KLUCZ_RAPORTU, wartosc: r, zaktualizowano: new Date().toISOString() });
    return r;
  };

  // Ślad na wypadek przekroczenia limitu czasu funkcji (wtedy końcowy raport się nie zapisze).
  await sb.from("ustawienia").upsert({
    klucz: KLUCZ_RAPORTU,
    wartosc: { ...raport, blad: "Synchronizacja trwa albo została przerwana (limit czasu) — dokończy się przy następnym uruchomieniu." },
    zaktualizowano: new Date().toISOString(),
  });

  try {
    if (!(await aktualnyToken())) {
      return zakoncz({ ...raport, blad: "Połączenie z Allegro wygasło — kliknij „Połącz ponownie” w Produkty → Allegro." });
    }

    // 1. Aktywne oferty z ilościami.
    const oferty = await wszystkieAktywne();
    if (oferty.length === 0) return zakoncz({ ...raport, blad: "Allegro zwróciło 0 aktywnych ofert — stany bez zmian." });
    const wlasciwe = oferty.filter((o) => !czyDamski(String(o.name ?? "")));
    raport.aktywneOferty = oferty.length;
    raport.pominieteDamskie = oferty.length - wlasciwe.length;
    const aktywne = new Map(wlasciwe.map((o) => [o.id, o]));

    // 2. Lista ID produktów + zapisane powiązania (lekkie zapytania, stronicowane po 1000).
    const strony = async <T,>(zapytanie: (od: number, doo: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
      const wynik: T[] = [];
      for (let od = 0; od < 50000; od += 1000) {
        const { data, error } = await zapytanie(od, od + 999);
        if (error) throw new Error(error.message);
        wynik.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return wynik;
    };
    const idProduktow = await strony<{ id: string }>((od, doo) => sb.from("produkty").select("id").like("id", "al-%").order("id").range(od, doo));
    const istnieje = new Set(idProduktow.map((p) => String(p.id)));

    // 3. Powiązania oferta → produkt + rozmiar.
    const zapisane = await strony<Powiazanie>((od, doo) => sb.from("allegro_oferty").select("*").order("oferta_id").range(od, doo));
    const powiazania = new Map<string, Powiazanie>(zapisane.map((p) => [p.oferta_id, p]));

    const ponowOd = Date.now() - PONOW_NIEDOPASOWANE_PO_DNIACH * 86400000;
    const doSprawdzenia = wlasciwe.filter((o) => {
      const p = powiazania.get(o.id);
      if (!p) return true;
      if (p.produkt_id) return !istnieje.has(p.produkt_id); // produkt scalony na nowo/usunięty
      return new Date(p.sprawdzono).getTime() < ponowOd;
    });

    // Dane do dopasowania (nazwa, opis…) pobieramy tylko, gdy są nowe oferty do powiązania.
    const poKluczu = new Map<string, any[]>();
    const poNazwie = new Map<string, any[]>();
    let indeks: IndeksZdjec | null = null;
    if (doSprawdzenia.length) {
      // Dubel scalony w panelu (Duble) prowadzi do produktu, który został.
      const produkty = (
        await strony<any>((od, doo) =>
          sb.from("produkty").select("id, nazwa, kolor, cena, opis, rozmiary, zdjecia, zdjecie, ukryty, scalony:poprawki->>scalonyDo").like("id", "al-%").order("id").range(od, doo),
        )
      ).map((p) => (p.scalony ? { ...p, id: p.scalony } : p));
      indeks = indeksZdjec(produkty.filter((p) => !p.ukryty || p.scalony));
      const dodaj = (m: Map<string, any[]>, k: string, p: any) => (m.get(k) ?? []).some((x) => x.id === p.id) || m.set(k, [...(m.get(k) ?? []), p]);
      for (const p of produkty) {
        const k = kluczScalania(p);
        dodaj(poKluczu, k, p);
        dodaj(poNazwie, k.split("|").slice(0, 2).join("|"), p);
      }
    }

    const wybierz = (kandydaci: any[] | undefined, rozmiar: string | null): any | null => {
      if (!kandydaci?.length) return null;
      if (kandydaci.length === 1) return kandydaci[0];
      const zRozmiarem = rozmiar ? kandydaci.filter((p) => (p.rozmiary ?? []).map(String).includes(rozmiar)) : [];
      return zRozmiarem.length === 1 ? zRozmiarem[0] : null; // niejednoznaczne — lepiej nie zgadywać
    };

    const koniecCzasu = start + (opcje.budzetMs ?? 25000);
    // Opis rozmiaru z oferty (wymiary) — nowy rozmiar na Allegro dostaje w sklepie swój opis, nie cudzy.
    const opisyOfert = new Map<string, { rozmiar: string; html: string }>();
    const doSprawdzeniaWPanelu: Omit<WpisDoSprawdzenia, "czas">[] = [];
    const nowe = await poKolei(doSprawdzenia, 8, koniecCzasu, async (o): Promise<Powiazanie | null> => {
      try {
        const det = await szczegoly(o.id);
        const m = mapujOferte({ ...det, id: det?.id ?? o.id, name: det?.name ?? o.name });
        const klucz = kluczScalania(m.wiersz);
        const pasujacy =
          wybierz(poKluczu.get(klucz), m.rozmiar) ?? wybierz(poNazwie.get(klucz.split("|").slice(0, 2).join("|")), m.rozmiar);
        // Ten sam tytuł, kolor i cena to za mało — potrzebne wspólne zdjęcie. Inaczej oferta
        // czeka w panelu „Do sprawdzenia” (a sklep nie dokleja jej do cudzego produktu).
        let produkt = pasujacy;
        // Bez dopasowania po tytule: ten sam kolor + to samo zdjęcie główne = ten sam produkt (inna kropka w nazwie, inna cena).
        const tenSam = !pasujacy && indeks ? await tenSamProdukt(m.wiersz as any, indeks) : null;
        if (pasujacy) {
          const zp = await zdjeciaProduktu(sb, String(pasujacy.id));
          if (!zp || !(await pewneDopasowanie(m.wiersz as any, zp))) {
            produkt = null;
            doSprawdzeniaWPanelu.push({
              oferta: o.id,
              nazwa: String(o.name ?? det?.name ?? ""),
              rozmiar: m.rozmiar,
              cena: Number(m.wiersz.cena) || null,
              zdjecia: zdjeciaDoPodgladu(m.wiersz as any),
              kandydaci: [String(pasujacy.id)],
              powod: "ten sam tytuł, kolor i cena, ale inne zdjęcia — sprawdź, czy to ta sama rzecz",
            });
          }
        }
        const html = m.rozmiar ? (m.wiersz.opis_rozmiary as Record<string, string> | null)?.[m.rozmiar] : undefined;
        if (m.rozmiar && html) opisyOfert.set(o.id, { rozmiar: m.rozmiar, html });
        return {
          oferta_id: o.id,
          produkt_id: produkt ? String(produkt.id) : tenSam,
          rozmiar: m.rozmiar,
          nazwa: String(o.name ?? det?.name ?? "").slice(0, 200),
          ostatni_stan: null,
          sprawdzono: new Date().toISOString(),
        };
      } catch {
        return null; // spróbujemy przy następnej synchronizacji
      }
    });
    const udane = nowe.filter((x): x is Powiazanie => x !== null);
    await dodajDoSprawdzenia(sb, doSprawdzeniaWPanelu).catch(() => undefined);
    for (let i = 0; i < udane.length; i += 200) {
      const { error } = await sb.from("allegro_oferty").upsert(udane.slice(i, i + 200), { onConflict: "oferta_id" });
      if (error) throw new Error(error.message);
    }
    for (const p of udane) powiazania.set(p.oferta_id, p);
    raport.nowoPowiazane = udane.filter((p) => p.produkt_id).length;
    raport.doPowiazaniaZostalo = doSprawdzenia.length - udane.length;
    const kompletne = raport.doPowiazaniaZostalo === 0;

    for (const o of wlasciwe) {
      const p = powiazania.get(o.id);
      if (p && !p.produkt_id) {
        raport.niedopasowane++;
        if (raport.niedopasowaneLista.length < 40) raport.niedopasowaneLista.push({ oferta: o.id, nazwa: p.nazwa ?? String(o.name ?? ""), rozmiar: p.rozmiar });
      }
    }

    // 4. Docelowe ilości: produkt → rozmiar → sztuk (kilka ofert na ten sam rozmiar → większa, jak przy imporcie).
    const cel = new Map<string, Map<string, number>>();
    const ustaw = (produkt: string, rozmiar: string, ilosc: number) => {
      const m = cel.get(produkt) ?? new Map<string, number>();
      m.set(rozmiar, Math.max(m.get(rozmiar) ?? 0, ilosc));
      cel.set(produkt, m);
    };
    const ceny = new Map<string, number[]>(); // ceny aktywnych ofert produktu (cena w sklepie = cena z Allegro)
    for (const p of powiazania.values()) {
      if (!p.produkt_id || !istnieje.has(p.produkt_id)) continue;
      const o = aktywne.get(p.oferta_id);
      const rozmiar = p.rozmiar ?? ROZMIAR_BRAK;
      if (o) {
        raport.powiazane++;
        ustaw(p.produkt_id, rozmiar, Math.max(0, Math.floor(Number(o.stock?.available) || 0)));
        const c = Number(o.sellingMode?.price?.amount);
        if (c > 0) ceny.set(p.produkt_id, [...(ceny.get(p.produkt_id) ?? []), c]);
      } else if (kompletne) {
        // Oferta już nieaktywna (wyprzedana/zakończona). Zero tylko wtedy, gdy wszystkie
        // aktywne oferty są powiązane — inaczej mogła zostać wystawiona na nowo.
        ustaw(p.produkt_id, rozmiar, 0);
      }
    }

    // 5. Porównanie z aktualnym stanem sklepu (świeży odczyt — tuż przed zapisem).
    const ids = [...cel.keys()];
    const obecne: any[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await sb.from("produkty").select("id, nazwa, rozmiary, stan, stan_rozmiary, opis_rozmiary, cena, badge").in("id", ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
      obecne.push(...(data ?? []));
    }

    let rozmiarowSklepu = 0;
    let doWyzerowania = 0;
    const aktualizacje: { p: any; sr: Record<string, number> | null; stan: number; rozmiary: string[]; zmiany: ZmianaStanu[]; opisy?: Record<string, string>; cena?: number }[] = [];
    // Brakujące opisy rozmiarów z właśnie powiązanych ofert (istniejących nie nadpisujemy).
    const noweOpisy = new Map<string, Record<string, string>>();
    for (const [oferta, o] of opisyOfert) {
      const pid = powiazania.get(oferta)?.produkt_id;
      if (!pid) continue;
      noweOpisy.set(pid, { ...(noweOpisy.get(pid) ?? {}), [o.rozmiar]: o.html });
    }
    for (const p of obecne) {
      const docelowe = cel.get(p.id)!;
      const sr: Record<string, number> = { ...((p.stan_rozmiary as Record<string, number> | null) ?? {}) };
      const rozmiary = new Set<string>((p.rozmiary ?? []).map(String));
      const zmiany: ZmianaStanu[] = [];
      let stanBezRozmiaru: number | null = null;
      for (const [rozmiar, ilosc] of docelowe) {
        if (rozmiar === ROZMIAR_BRAK) {
          stanBezRozmiaru = ilosc;
          if ((p.stan ?? 0) !== ilosc) zmiany.push({ produkt: p.id, nazwa: p.nazwa, rozmiar: null, z: p.stan ?? 0, na: ilosc });
          continue;
        }
        const bylo = Number(sr[rozmiar] ?? 0);
        if (bylo !== ilosc || !(rozmiar in sr)) {
          if (bylo !== ilosc) zmiany.push({ produkt: p.id, nazwa: p.nazwa, rozmiar, z: bylo, na: ilosc });
          if (bylo > 0 && ilosc === 0) doWyzerowania++;
          sr[rozmiar] = ilosc;
        }
        if (ilosc > 0) rozmiary.add(rozmiar);
      }
      for (const r of Object.keys((p.stan_rozmiary as Record<string, number> | null) ?? {})) {
        rozmiarowSklepu++;
        if (!docelowe.has(r)) raport.bezPowiazania++;
      }
      // Rozmiar bez żadnej oferty na Allegro (stary stan) → 0 — tylko przy pełnej liście ofert.
      if (kompletne && docelowe.size && !docelowe.has(ROZMIAR_BRAK))
        for (const r of Object.keys(sr))
          if (!docelowe.has(r) && (Number(sr[r]) || 0) > 0) {
            zmiany.push({ produkt: p.id, nazwa: p.nazwa, rozmiar: r, z: Number(sr[r]) || 0, na: 0 });
            doWyzerowania++;
            sr[r] = 0;
          }
      // Cena z aktywnych ofert (najczęstsza, przy remisie wyższa); produkt z obniżką „-X%” w panelu — bez zmian.
      const nowaCena = /\d+\s*%/.test(String(p.badge ?? "")) ? null : wybierzCene(ceny.get(p.id) ?? []);
      const cenaZmiana = nowaCena != null && Math.abs(nowaCena - Number(p.cena)) >= 0.005 ? nowaCena : undefined;
      if (cenaZmiana != null) raport.ceny = (raport.ceny ?? 0) + 1;
      const obecneOpisy = (p.opis_rozmiary as Record<string, string> | null) ?? {};
      const brakujace = Object.fromEntries(Object.entries(noweOpisy.get(p.id) ?? {}).filter(([r]) => !obecneOpisy[r]));
      const opisy = Object.keys(brakujace).length ? { ...obecneOpisy, ...brakujace } : undefined;
      if (!zmiany.length && !opisy && cenaZmiana == null) continue;
      const maRozmiary = Object.keys(sr).length > 0;
      const stan = maRozmiary ? Object.values(sr).reduce((s, v) => s + (Number(v) || 0), 0) : (stanBezRozmiaru ?? p.stan ?? 0);
      aktualizacje.push({ p, sr: maRozmiary ? sr : null, stan, rozmiary: [...rozmiary].sort(porownajRozmiary), zmiany, opisy, cena: cenaZmiana });
    }

    if (rozmiarowSklepu > 20 && doWyzerowania > rozmiarowSklepu * MAX_UDZIAL_ZER) {
      return zakoncz({
        ...raport,
        blad: `Wstrzymano: synchronizacja wyzerowałaby ${doWyzerowania} z ${rozmiarowSklepu} rozmiarów naraz — to wygląda na błąd po stronie Allegro. Stany bez zmian.`,
      });
    }

    // 6. Zapis tylko zmienionych produktów + maile „znów dostępne".
    const zmienioneId: string[] = [];
    for (let i = 0; i < aktualizacje.length; i += 10) {
      await Promise.all(
        aktualizacje.slice(i, i + 10).map(async (a) => {
          const { error } = await sb
            .from("produkty")
            .update({ stan_rozmiary: a.sr, stan: a.stan, rozmiary: a.rozmiary, ...(a.opisy ? { opis_rozmiary: a.opisy } : {}), ...(a.cena != null ? { cena: a.cena } : {}) })
            .eq("id", a.p.id);
          if (error) return;
          raport.zmienione++;
          zmienioneId.push(a.p.id);
          for (const z of a.zmiany) if (raport.zmianyLista.length < 80) raport.zmianyLista.push(z);
          try {
            await powiadomOOdblokowaniu(sb, a.p.id, a.p.nazwa ?? "Produkt", BAZA_URL, a.p.stan ?? null, a.p.stan_rozmiary ?? null, a.stan, a.sr);
          } catch {
            /* mail nie blokuje synchronizacji */
          }
        }),
      );
    }

    // Ostatnio widziana ilość na Allegro (diagnostyka) — zapis tylko tam, gdzie się zmieniła.
    const widziane = [...powiazania.values()]
      .filter((p) => p.produkt_id && aktywne.has(p.oferta_id))
      .map((p) => ({ ...p, ostatni_stan: Math.max(0, Math.floor(Number(aktywne.get(p.oferta_id)!.stock?.available) || 0)) }))
      .filter((p) => p.ostatni_stan !== powiazania.get(p.oferta_id)?.ostatni_stan);
    // Tylko ilość (nie cały wiersz z pamięci) — powiązanie zmienione w panelu w trakcie
    // synchronizacji (np. rozdzielony produkt) nie może zostać nadpisane starszą wersją.
    for (let i = 0; i < widziane.length; i += 10) {
      await Promise.all(
        widziane.slice(i, i + 10).map((p) => sb.from("allegro_oferty").update({ ostatni_stan: p.ostatni_stan }).eq("oferta_id", p.oferta_id)),
      );
    }

    if (raport.zmienione > 0) odswiezPoZmianieStanu(zmienioneId);
    return zakoncz({ ...raport, ok: true });
  } catch (e) {
    return zakoncz({ ...raport, blad: e instanceof Error ? e.message : "Nieznany błąd synchronizacji." });
  }
}

export async function ostatniRaport(): Promise<RaportStanow | null> {
  const sb = sbService();
  if (!sb) return null;
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_RAPORTU).maybeSingle();
  return (data?.wartosc as RaportStanow | undefined) ?? null;
}
