import { czyAdmin } from "@/lib/adminAuth";
import { zrodloAllegro } from "@/lib/allegro";
import { allegroSkonfigurowany, stanPolaczenia, rozpocznijDevice, sprawdzDevice, allegroGet } from "@/lib/allegro";
import { bazaNazwy, czyDamski, importujStrone, mapujOferte, przeklasyfikuj, przeliczRozmiaryZAllegro, scalProdukty, szczegoly } from "@/lib/allegroImport";
import { wykonajNaprawy } from "@/lib/naprawyProduktow";
import { ladnaNazwa } from "@/lib/nazwa";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { sbService } from "@/lib/supabase";
import { ostatniRaport, synchronizujStany, wszystkieAktywne } from "@/lib/allegroStany";
import { kandydaciDoPobrania, pobierzPorcje, odswiezLicznikNowych } from "@/lib/allegroNowe";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // limit planu Hobby

/* eslint-disable @typescript-eslint/no-explicit-any */

// Status połączenia z Allegro. ?probka=1 → kształt jednej zapisanej oferty (diagnostyka).
export async function GET(req: Request) {
  zrodloAllegro("panel");
  if (!czyAdmin()) return Response.json({ ok: false }, { status: 401 });
  const url = new URL(req.url);
  if (url.searchParams.get("synchronizacja")) {
    return Response.json({ ok: true, raport: await ostatniRaport() });
  }
  // Produkty sklepu powiązane z ofertami Allegro (ich stany ustawia synchronizacja).
  if (url.searchParams.get("powiazane")) {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, ids: [] });
    const { data } = await sb.from("allegro_oferty").select("produkt_id").not("produkt_id", "is", null).limit(10000);
    return Response.json({ ok: true, ids: [...new Set((data ?? []).map((r: any) => String(r.produkt_id)))] });
  }
  if (url.searchParams.get("diag") === "stany") {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Brak bazy" });
    const licz = async (f?: (q: any) => any) => {
      let q = sb.from("produkty").select("*", { count: "exact", head: true });
      if (f) q = f(q);
      const { count } = await q;
      return count ?? 0;
    };
    return Response.json({
      ok: true,
      wszystkie: await licz(),
      al: await licz((q) => q.like("id", "al-%")),
      widoczne: await licz((q) => q.eq("ukryty", false)),
      ukryte: await licz((q) => q.eq("ukryty", true)),
      al_widoczne: await licz((q) => q.like("id", "al-%").eq("ukryty", false)),
    });
  }
  // Zgodność stanów 1:1 (tylko odczyt): aktywne oferty Allegro → produkt + rozmiar vs stan w sklepie.
  if (url.searchParams.get("diag") === "zgodnosc") {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Brak bazy" });
    try {
      const aktywne = await wszystkieAktywne();
      const ilosc = new Map(aktywne.map((o: any) => [String(o.id), Math.max(0, Math.floor(Number(o.stock?.available) || 0))]));
      const strony = async (q: (od: number, doo: number) => any) => {
        const w: any[] = [];
        for (let od = 0; od < 50000; od += 1000) {
          const { data, error } = await q(od, od + 999);
          if (error) throw new Error(error.message);
          w.push(...(data ?? []));
          if ((data ?? []).length < 1000) break;
        }
        return w;
      };
      const pow = await strony((od, doo) => sb.from("allegro_oferty").select("oferta_id, produkt_id, rozmiar").order("oferta_id").range(od, doo));
      const prod = await strony((od, doo) => sb.from("produkty").select("id, nazwa, stan, stan_rozmiary, ukryty").eq("ukryty", false).order("id").range(od, doo));
      // Oczekiwany stan: dla każdego rozmiaru największa ilość z aktywnych ofert (tak liczy synchronizacja).
      const cel = new Map<string, Map<string, number>>();
      const ofertyProduktu = new Map<string, number>();
      let niepowiazane = 0;
      const znane = new Set<string>();
      for (const r of pow) {
        znane.add(String(r.oferta_id));
        if (!r.produkt_id) continue;
        ofertyProduktu.set(r.produkt_id, (ofertyProduktu.get(r.produkt_id) ?? 0) + 1);
        const n = ilosc.get(String(r.oferta_id));
        const m = cel.get(r.produkt_id) ?? new Map<string, number>();
        const k = r.rozmiar ?? "";
        m.set(k, Math.max(m.get(k) ?? 0, n ?? 0));
        cel.set(r.produkt_id, m);
      }
      for (const o of aktywne) if (!znane.has(String(o.id))) niepowiazane++;
      const rozne: any[] = [];
      const bezOfertZeStanem: any[] = [];
      for (const p of prod) {
        const sr = (p.stan_rozmiary ?? {}) as Record<string, number>;
        const m = cel.get(p.id);
        if (!m) {
          const s = Object.keys(sr).length ? Object.values(sr).reduce((a, b) => a + (Number(b) || 0), 0) : p.stan;
          if (s == null || Number(s) > 0) bezOfertZeStanem.push({ id: p.id, nazwa: p.nazwa, stan: s ?? "bez limitu" });
          continue;
        }
        for (const r of new Set([...Object.keys(sr), ...m.keys()])) {
          const sklep = r === "" ? Number(p.stan) || 0 : Number(sr[r]) || 0;
          const allegro = m.get(r) ?? 0;
          if (sklep !== allegro) rozne.push({ id: p.id, nazwa: p.nazwa, rozmiar: r || null, sklep, allegro });
        }
      }
      return Response.json({ ok: true, aktywneOferty: aktywne.length, niepowiazane, produktyZOfertami: cel.size, rozne, bezOfertZeStanem });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" });
    }
  }
  // Oferty Allegro przypięte do produktu i ich parametry rozmiaru (np. koszula: „Rozmiar” + „Rozmiar kołnierzyka”).
  if (url.searchParams.get("diag") === "rozmiary") {
    const sb = sbService();
    const pid = url.searchParams.get("id") ?? "";
    if (!sb || !/^[\w-]{3,40}$/.test(pid)) return Response.json({ ok: false, blad: "Zły id" });
    const { data } = await sb.from("allegro_oferty").select("oferta_id, rozmiar, ostatni_stan").eq("produkt_id", pid).limit(40);
    const oferty = [];
    for (const r of (data ?? []) as any[]) {
      try {
        const o: any = await szczegoly(String(r.oferta_id));
        const params = [...((Array.isArray(o?.productSet) && o.productSet[0]?.product?.parameters) || []), ...(o?.parameters ?? [])];
        oferty.push({
          oferta: r.oferta_id,
          zapisanyRozmiar: r.rozmiar,
          ostatniStan: r.ostatni_stan,
          status: o?.publication?.status ?? null,
          sztuk: o?.stock?.available ?? null,
          rozmiary: params.filter((p: any) => /rozmiar|obw[oó]d|ko[lł]nierz/i.test(String(p?.name ?? ""))).map((p: any) => ({ nazwa: p?.name, wartosci: p?.values ?? (p?.valuesLabels ?? []) })),
        });
      } catch (e) {
        oferty.push({ oferta: r.oferta_id, zapisanyRozmiar: r.rozmiar, blad: e instanceof Error ? e.message.slice(0, 120) : "błąd" });
      }
    }
    return Response.json({ ok: true, oferty });
  }
  // Opisy: sklep ↔ każda oferta Allegro produktu (tekst bez HTML) — do porównania, tylko odczyt.
  if (url.searchParams.get("diag") === "opisy") {
    const sb = sbService();
    const pid = url.searchParams.get("id") ?? "";
    if (!sb || !/^[\w-]{3,40}$/.test(pid)) return Response.json({ ok: false, blad: "Zły id" });
    const tekst = (h: string | null | undefined) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const { data: p } = await sb.from("produkty").select("opis, opis_html, opis_rozmiary, poprawki").eq("id", pid).maybeSingle();
    const { data } = await sb.from("allegro_oferty").select("oferta_id, rozmiar").eq("produkt_id", pid).limit(40);
    const oferty = [];
    for (const r of (data ?? []) as any[]) {
      try {
        const o: any = await szczegoly(String(r.oferta_id));
        const m = mapujOferte(o);
        oferty.push({ oferta: r.oferta_id, rozmiar: r.rozmiar, nazwa: o?.name ?? null, opis: tekst(m.wiersz.opis_html as string) || tekst(m.wiersz.opis as string) });
      } catch (e) {
        oferty.push({ oferta: r.oferta_id, rozmiar: r.rozmiar, blad: e instanceof Error ? e.message.slice(0, 120) : "błąd" });
      }
    }
    const rozm = (p?.opis_rozmiary ?? {}) as Record<string, string>;
    return Response.json({
      ok: true,
      sklep: {
        opis: tekst((p as any)?.opis_html) || tekst((p as any)?.opis),
        poprawkaOpisu: (p as any)?.poprawki?.opisHtml ? tekst((p as any).poprawki.opisHtml) : null,
        poprawioneRozmiary: Object.keys((p as any)?.poprawki?.opisRozmiary ?? {}),
        opisyRozmiarow: Object.fromEntries(Object.entries(rozm).map(([k, v]) => [k, tekst(v)])),
      },
      oferty,
    });
  }
  // Wyszukanie ofert na koncie Allegro po frazie w tytule (tylko odczyt) — np. do dopasowania ręcznych kart.
  if (url.searchParams.get("diag") === "szukaj") {
    const q = (url.searchParams.get("q") ?? "").slice(0, 80);
    if (!q.trim()) return Response.json({ ok: false, blad: "Podaj frazę" });
    try {
      const sb = sbService();
      const wyniki: any[] = [];
      for (const status of ["ACTIVE", "ENDED"]) {
        const d: any = await allegroGet(`/sale/offers?limit=100&name=${encodeURIComponent(q)}&publication.status=${status}`);
        for (const o of d?.offers ?? []) wyniki.push({ id: o.id, nazwa: o.name, status, sztuk: o.stock?.available ?? null, cena: o.sellingMode?.price?.amount ?? null, zdjecie: o.primaryImage?.url ?? null });
      }
      const ids = wyniki.map((w) => String(w.id));
      const { data } = sb && ids.length ? await sb.from("allegro_oferty").select("oferta_id, produkt_id, rozmiar").in("oferta_id", ids) : { data: [] as any[] };
      const pow = new Map(((data ?? []) as any[]).map((r) => [String(r.oferta_id), r]));
      return Response.json({ ok: true, oferty: wyniki.map((w) => ({ ...w, produkt: pow.get(String(w.id))?.produkt_id ?? null, rozmiar: pow.get(String(w.id))?.rozmiar ?? null })) });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" });
    }
  }
  if (url.searchParams.get("diag") === "oferty") {
    try {
      const all: any = await allegroGet("/sale/offers?limit=100&offset=0");
      const active: any = await allegroGet("/sale/offers?limit=100&offset=0&publication.status=ACTIVE");
      const strona2: any = await allegroGet("/sale/offers?limit=100&offset=100&publication.status=ACTIVE");
      const nazwaGirl = (arr: any[]) => (arr ?? []).filter((o) => /dziewcz|dziwcz|sukienk|legins/i.test(o?.name || "")).length;
      return Response.json({
        ok: true,
        totalCount_wszystkie: all?.totalCount ?? all?.count ?? null,
        totalCount_aktywne: active?.totalCount ?? active?.count ?? null,
        offset0_zwrocono: (active?.offers ?? []).length,
        offset0_pierwsza: active?.offers?.[0]?.id,
        offset100_zwrocono: (strona2?.offers ?? []).length,
        offset100_pierwsza: strona2?.offers?.[0]?.id,
        paginacja_przesuwa_sie: active?.offers?.[0]?.id !== strona2?.offers?.[0]?.id,
        girl_w_offset0: nazwaGirl(active?.offers),
        girl_w_offset100: nazwaGirl(strona2?.offers),
      });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" });
    }
  }
  // Porównanie: wszystkie AKTYWNE oferty Allegro ↔ produkty w sklepie.
  // Dopasowanie po nazwie (tak jak ją tworzy import) + cenie.
  if (url.searchParams.get("diag") === "porownanie") {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Brak bazy" });
    try {
      const oferty: any[] = [];
      for (let offset = 0; offset < 5000; offset += 100) {
        const d: any = await allegroGet(`/sale/offers?limit=100&offset=${offset}&publication.status=ACTIVE`);
        const partia: any[] = d?.offers ?? [];
        oferty.push(...partia);
        if (partia.length < 100) break;
      }
      const produkty: any[] = [];
      for (let from = 0; from < 30000; from += 1000) {
        const { data, error } = await sb.from("produkty").select("id, nazwa, cena, ukryty, stan").order("id").range(from, from + 999);
        if (error) return Response.json({ ok: false, blad: error.message });
        produkty.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }

      const norm = (s: string) => ladnaNazwa(bazaNazwy(bazaNazwy(s || ""))).toLowerCase().replace(/\s+/g, " ").trim();
      const cenaOf = (o: any) => Number(o?.sellingMode?.price?.amount ?? 0);
      const klucz = (n: string, c: unknown) => norm(n) + "|" + Number(c ?? 0).toFixed(2);

      const sklepPoKluczu = new Map<string, any>();
      const sklepPoNazwie = new Map<string, any[]>();
      for (const p of produkty) {
        sklepPoKluczu.set(klucz(p.nazwa, p.cena), p);
        const n = norm(p.nazwa);
        sklepPoNazwie.set(n, [...(sklepPoNazwie.get(n) ?? []), p]);
      }

      const brakuje: any[] = [];
      const innaCena: any[] = [];
      const ukryteNaStronie: any[] = [];
      const kluczeOfert = new Set<string>();
      let damskie = 0;
      for (const o of oferty) {
        if (czyDamski(o?.name)) { damskie++; continue; }
        const c = cenaOf(o);
        const k = klucz(o?.name, c);
        kluczeOfert.add(k);
        const p = sklepPoKluczu.get(k);
        const wpis = { oferta: o?.id, nazwa: o?.name, cena: c, sztuk: o?.stock?.available ?? null };
        if (p) {
          if (p.ukryty) ukryteNaStronie.push({ ...wpis, produkt: p.id });
          continue;
        }
        const tenSam = sklepPoNazwie.get(norm(o?.name));
        if (tenSam?.length) innaCena.push({ ...wpis, cenaNaStronie: tenSam.map((x) => Number(x.cena)) });
        else brakuje.push(wpis);
      }
      // Produkty z Allegro widoczne w sklepie, dla których nie ma już aktywnej oferty.
      const nieaktualne = produkty
        .filter((p) => String(p.id).startsWith("al-") && !p.ukryty && !kluczeOfert.has(klucz(p.nazwa, p.cena)))
        .map((p) => ({ produkt: p.id, nazwa: p.nazwa, cena: Number(p.cena), stan: p.stan }));

      return Response.json({
        ok: true,
        aktywneOferty: oferty.length,
        pominieteDamskie: damskie,
        produktySklep: produkty.length,
        brakujeNaStronie: brakuje.length,
        innaCenaNaStronie: innaCena.length,
        ukryteNaStronie: ukryteNaStronie.length,
        nieaktualneNaStronie: nieaktualne.length,
        listy: { brakuje, innaCena, ukryteNaStronie, nieaktualne },
      });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" });
    }
  }
  if (url.searchParams.get("probka")) {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Brak bazy" });
    const { data } = await sb.from("produkty").select("id, opis, opis_html, kolor, rozmiary, allegro_surowe").not("allegro_surowe", "is", null).limit(1).maybeSingle();
    const o: any = data?.allegro_surowe;
    if (!o) return Response.json({ ok: false, blad: "Brak zapisanej surowej oferty" });
    const prod: any = Array.isArray(o?.productSet) && o.productSet[0]?.product ? o.productSet[0].product : null;
    const opisItem: any = (o?.description?.sections ?? []).flatMap((s: any) => s?.items ?? []).find((it: any) => it?.type === "TEXT");
    return Response.json({
      ok: true,
      // Co ZAPISANO w bazie:
      zapisane: {
        opis_len: (data?.opis ?? "").length,
        opis_html_len: (data?.opis_html ?? "").length,
        kolor: data?.kolor ?? null,
        rozmiary: data?.rozmiary ?? [],
      },
      // Pole treści TEXT w opisie (żeby potwierdzić nazwę pola):
      opisItemKlucze: opisItem ? Object.keys(opisItem) : null,
      // Parametry PRODUKTU (tu powinny być Kolor/Rozmiar/materiał):
      productKlucze: prod ? Object.keys(prod) : null,
      productParametry: prod?.parameters ? prod.parameters.map((p: any) => ({ name: p?.name, values: p?.values })).slice(0, 60) : null,
      // Tabela rozmiarów:
      sizeTable: o?.sizeTable ?? null,
    });
  }
  const polaczenie = allegroSkonfigurowany() ? await stanPolaczenia() : { stan: "brak" as const };
  return Response.json({
    ok: true,
    skonfigurowany: allegroSkonfigurowany(),
    polaczony: polaczenie.stan === "ok",
    wygaslo: polaczenie.stan === "wygaslo",
    bladPolaczenia: polaczenie.blad ?? null,
    historiaPolaczenia: "historia" in polaczenie ? (polaczenie.historia ?? []) : [],
  });
}

// Akcje: start (device flow), poll (sprawdź autoryzację), import (pobierz oferty).
export async function POST(req: Request) {
  zrodloAllegro("panel");
  if (!czyAdmin()) return Response.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { akcja?: string; deviceCode?: string; tylkoAktywne?: boolean; offset?: number; usunNieaktualne?: boolean; ids?: string[]; dokladajRozmiary?: boolean; noweProdukty?: string[] };

  if (b.akcja === "start") {
    const r = await rozpocznijDevice();
    if (!r.ok || !r.dane) return Response.json({ ok: false, blad: r.blad }, { status: 400 });
    return Response.json({
      ok: true,
      deviceCode: r.dane.device_code,
      userCode: r.dane.user_code,
      link: r.dane.verification_uri_complete,
      interval: r.dane.interval,
      wygasa: r.dane.expires_in,
    });
  }

  if (b.akcja === "poll") {
    if (!b.deviceCode) return Response.json({ ok: false, blad: "Brak device_code" }, { status: 400 });
    const r = await sprawdzDevice(b.deviceCode);
    return Response.json(r);
  }

  // „Wyczyść zaimportowane” i „Usuń WSZYSTKIE produkty” usunięte z panelu (12.12.2026) — kasowały
  // cały katalog jednym kliknięciem, a sklep ich już nie potrzebuje.

  // Rozdzielenie pomieszanych produktów (lib/naprawyProduktow) — bezpieczne do powtórzenia.
  if (b.akcja === "naprawy") {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Brak bazy" }, { status: 500 });
    const wyniki = await wykonajNaprawy(sb);
    return Response.json({ ok: wyniki.every((w) => w.ok), wyniki });
  }

  if (b.akcja === "scal") {
    // usunNieaktualne tylko po pełnym imporcie (panel/skrypt) — cron scala bez usuwania.
    const r = await scalProdukty({ usunNieaktualne: b.usunNieaktualne === true });
    if (r.ok) odswiezPoZmianieStanu();
    return Response.json(r, { status: r.ok ? 200 : 500 });
  }

  // „Pobierz nowe": najpierw lista ofert, których sklep nie zna, potem porcje (panel woła w pętli).
  if (b.akcja === "nowe_lista") {
    try {
      const lista = await kandydaciDoPobrania();
      await odswiezLicznikNowych({ kandydaci: lista.kandydaci }).catch(() => undefined); // Pulpit = stan na teraz
      return Response.json({ ok: true, ...lista });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" }, { status: 500 });
    }
  }
  if (b.akcja === "nowe_porcja") {
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^\d{5,20}$/.test(x)).slice(0, 15);
    if (!ids.length) return Response.json({ ok: false, blad: "Brak ofert" }, { status: 400 });
    try {
      const noweProdukty = (Array.isArray(b.noweProdukty) ? b.noweProdukty : []).map(String).filter((x) => x.startsWith("al-m-")).slice(0, 2000);
      const wyniki = await pobierzPorcje(ids, { dokladajRozmiary: b.dokladajRozmiary === true, noweProdukty });
      if (wyniki.some((w) => w.wynik === "dodany" || w.wynik === "nowy-rozmiar")) odswiezPoZmianieStanu();
      const POWIAZANE = ["dodany", "nowy-rozmiar", "brak-rozmiaru", "jest"];
      await odswiezLicznikNowych({ rozwiazane: wyniki.filter((w) => POWIAZANE.includes(w.wynik)).map((w) => w.oferta) }).catch(() => undefined);
      return Response.json({ ok: true, wyniki });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "błąd" }, { status: 500 });
    }
  }

  if (b.akcja === "synchronizuj_stany") {
    // To samo co codzienna synchronizacja — na żądanie z panelu.
    const r = await synchronizujStany({ zrodlo: "panel" });
    return Response.json(r, { status: r.ok ? 200 : 500 });
  }

  // Przeliczenie rozmiarów produktu z jego ofert Allegro (np. koszule: rozmiar według kołnierzyka).
  if (b.akcja === "przelicz_rozmiary") {
    const sb = sbService();
    const ids = (b.ids ?? []).filter((x) => typeof x === "string" && /^[\w-]{3,40}$/.test(x)).slice(0, 10);
    if (!sb || !ids.length) return Response.json({ ok: false, blad: "Brak produktów" }, { status: 400 });
    const wyniki: Record<string, unknown> = {};
    for (const id of ids) wyniki[id] = await przeliczRozmiaryZAllegro(sb, id).catch((e) => ({ ok: false, blad: e instanceof Error ? e.message : "błąd" }));
    odswiezPoZmianieStanu(ids);
    return Response.json({ ok: true, wyniki });
  }
  if (b.akcja === "przeklasyfikuj") {
    const r = await przeklasyfikuj();
    if (r.ok) odswiezPoZmianieStanu();
    return Response.json(r, { status: r.ok ? 200 : 500 });
  }

  if (b.akcja === "import") {
    // Import porcjami — panel woła w pętli ze zwiększanym offsetem (limit Hobby 60 s).
    const offset = Math.max(0, Number(b.offset) || 0);
    const r = await importujStrone(offset, 8, b.tylkoAktywne !== false);
    if (r.ok && r.zapisano > 0) odswiezPoZmianieStanu();
    return Response.json(r, { status: r.ok ? 200 : 500 });
  }

  return Response.json({ ok: false, blad: "Nieznana akcja" }, { status: 400 });
}
