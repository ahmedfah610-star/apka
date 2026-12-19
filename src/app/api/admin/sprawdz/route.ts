import { czyAdmin, odmowa } from "@/lib/adminAuth";
import { sbService } from "@/lib/supabase";
import { nazwaBezRozmiarow } from "@/lib/allegroImport";
import { ladnaNazwa } from "@/lib/nazwa";
import { decyzjaInny, decyzjaTenSam } from "@/lib/allegroNowe";
import { grupyZdjec, listaDoSprawdzenia, pominOferte, usunZeSprawdzenia } from "@/lib/watpliwe";
import { odlaczRozmiary } from "@/lib/rozdzielanie";
import { propozycjaPodzialu, wykonajPodzial } from "@/lib/rozdzielAllegro";
import { odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { ZNALEZIONE_PRZY_PRZEGLADZIE } from "@/lib/naprawyProduktow";
import { linkiProduktow } from "@/lib/linkiProduktow";
import { powiazWiele, powiazZAllegro, produktyBezOfert } from "@/lib/powiazanieOfert";
import { allegroSkonfigurowany, czyPolaczony } from "@/lib/allegro";
import { rozdzieloneId } from "@/lib/rozdzieloneProdukty";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* eslint-disable @typescript-eslint/no-explicit-any */

// Panel „Do sprawdzenia”: (1) oferty z Allegro, których sklep nie dołączył sam (ten sam tytuł,
// a inne zdjęcia), (2) produkty, w których opisy rozmiarów mają zupełnie różne zdjęcia —
// możliwe, że pod jednym produktem są różne rzeczy (do rozdzielenia albo oznaczenia „OK”).

const KLUCZ_OK = "pomieszane_ok";
const norm = (s: string) => ladnaNazwa(nazwaBezRozmiarow(s || "")).toLowerCase().trim();

async function wszystkie(sb: any, kolumny: string, filtr?: (q: any) => any): Promise<any[]> {
  const wynik: any[] = [];
  for (let od = 0; od < 20000; od += 1000) {
    let q = sb.from("produkty").select(kolumny).like("id", "al-%").order("id").range(od, od + 999);
    if (filtr) q = filtr(q);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    wynik.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return wynik;
}

export async function GET(req: Request) {
  if (!czyAdmin()) return odmowa();
  // Szukanie pomieszanych czyta opisy rozmiarów WSZYSTKICH produktów (kilka MB z bazy) — tylko na kliknięcie.
  const szukajPomieszanych = new URL(req.url).searchParams.get("pomieszane") === "1";
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  try {
    const [wszystkieWpisy, produkty, zOpisami, ok] = await Promise.all([
      listaDoSprawdzenia(sb),
      wszystkie(sb, "id, nazwa, kolor, cena, rozmiary, zdjecie, ukryty, scalony:poprawki->>scalonyDo"),
      szukajPomieszanych
        ? wszystkie(sb, "id, nazwa, kolor, cena, rozmiary, zdjecia, opis_rozmiary", (q) => q.not("opis_rozmiary", "is", null).eq("ukryty", false))
        : Promise.resolve([] as any[]),
      sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_OK).maybeSingle(),
    ]);
    // Oferta już przypisana do produktu (decyzja, podział, scalenie) — znika z kolejki na stałe.
    const przypisane = new Set<string>();
    const poIdWszystkich = new Set(produkty.map((p) => String(p.id)));
    const idOfert = wszystkieWpisy.map((w) => w.oferta);
    for (let i = 0; i < idOfert.length; i += 200) {
      const { data } = await sb.from("allegro_oferty").select("oferta_id, produkt_id").in("oferta_id", idOfert.slice(i, i + 200)).not("produkt_id", "is", null);
      // Tylko przypisanie do ISTNIEJĄCEGO produktu się liczy (tak samo jak przy pobieraniu nowych ofert).
      for (const r of (data ?? []) as { oferta_id: string; produkt_id: string }[]) if (poIdWszystkich.has(String(r.produkt_id))) przypisane.add(String(r.oferta_id));
    }
    if (przypisane.size) await usunZeSprawdzenia(sb, [...przypisane]);
    const wpisy = wszystkieWpisy.filter((w) => !przypisane.has(w.oferta));
    const poId = new Map(produkty.map((p) => [String(p.id), p]));
    const poNazwie = new Map<string, any[]>();
    for (const p of produkty) poNazwie.set(norm(p.nazwa), [...(poNazwie.get(norm(p.nazwa)) ?? []), p]);
    const opis = (p: any) => ({ id: p.id, nazwa: p.nazwa, kolor: p.kolor, cena: p.cena, rozmiary: p.rozmiary ?? [], zdjecie: p.zdjecie, ukryty: !!p.ukryty });

    const oferty = wpisy
      .map((w) => {
        const ids = [...new Set([...w.kandydaci, ...(poNazwie.get(norm(w.nazwa)) ?? []).map((p) => String(p.id))])].slice(0, 8);
        // Scalony dubel (ukryty) → karta, do której go scalono; inne ukryte pomijamy.
        const docelowe = [...new Set(ids.map((id) => poId.get(id)).filter(Boolean).map((p: any) => (p.ukryty ? (p.scalony ? String(p.scalony) : null) : String(p.id))).filter((x): x is string => !!x))];
        return { ...w, kandydaci: docelowe.map((id) => poId.get(id)).filter((p: any) => p && !p.ukryty).map(opis) };
      })
      .reverse(); // najnowsze na górze

    const juzOk = new Set<string>(((ok.data?.wartosc as { ids?: string[] } | null)?.ids ?? []).map(String));
    // Już rozdzielone (i nowe produkty z podziału) nie wracają na listę — decyzja jest zapamiętana.
    const zrobione = await rozdzieloneId(sb);
    // Znalezione przy przeglądzie zdjęć (także te bez zdjęć w opisach rozmiarów) — zawsze na liście.
    const znane = new Set(ZNALEZIONE_PRZY_PRZEGLADZIE);
    // (lekkie zapytanie po kilkudziesięciu ID — także bez klikania „Szukaj pomieszanych”)
    const brakujace = ZNALEZIONE_PRZY_PRZEGLADZIE.filter((id) => !zOpisami.some((p) => p.id === id));
    const dodatkowe = brakujace.length
      ? ((await sb.from("produkty").select("id, nazwa, kolor, cena, rozmiary, zdjecia, opis_rozmiary").in("id", brakujace).eq("ukryty", false)).data ?? [])
      : [];
    const pomieszane = [...zOpisami, ...dodatkowe]
      .filter((p) => !juzOk.has(String(p.id)) && !zrobione.has(String(p.id)))
      .map((p) => ({ ...opis(p), zdjecie: (p.zdjecia ?? [])[0] ?? null, zdjecia: p.zdjecia ?? [], grupy: grupyZdjec(p.opis_rozmiary), przeglad: znane.has(String(p.id)) }))
      .filter((p) => p.przeglad || p.grupy.length >= 2)
      .filter((p) => (p.rozmiary ?? []).length >= 2)
      .sort((a, b) => Number(b.przeglad) - Number(a.przeglad));

    // Linki do wszystkich rozdzielonych produktów (widoczne w sklepie).
    const rozdzielone = (await linkiProduktow(sb, [...zrobione])).filter((l) => !l.ukryty).sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));
    return Response.json({ ok: true, oferty, pomieszane, rozdzielone, pomieszaneSprawdzone: szukajPomieszanych }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!czyAdmin()) return odmowa();
  const sb = sbService();
  if (!sb) return Response.json({ ok: false, blad: "Brak bazy." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as Record<string, any>;
  const tekst = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  try {
    if (b.akcja === "ten-sam") {
      const r = await decyzjaTenSam(tekst(b.oferta, 40), tekst(b.produkt, 80));
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.akcja === "inny") {
      const r = await decyzjaInny(tekst(b.oferta, 40));
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.akcja === "odlacz") {
      const rozmiary = Array.isArray(b.rozmiary) ? b.rozmiary.map((x: unknown) => tekst(x, 20)).filter(Boolean) : [];
      const zdjecia = Array.isArray(b.zdjecia) ? b.zdjecia.map((x: unknown) => tekst(x, 500)).filter((u: string) => /^https:\/\//.test(u)) : [];
      const nazwa = tekst(b.nazwa, 150);
      if (!nazwa) return Response.json({ ok: false, blad: "Wpisz nazwę nowego produktu." }, { status: 400 });
      const r = await odlaczRozmiary(sb, { produkt: tekst(b.produkt, 80), rozmiary, nazwa, kolor: tekst(b.kolor, 60) || undefined, zdjecia });
      if (r.ok) odswiezPoZmianieStanu();
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    // „Rozdziel według Allegro”: podgląd grup (oferty → kolor, zdjęcia, rozmiary), potem wykonanie.
    if (b.akcja === "podzial-podglad") {
      const r = await propozycjaPodzialu(sb, tekst(b.produkt, 80), b.osobno === true);
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    if (b.akcja === "podzial") {
      const r = await wykonajPodzial(sb, tekst(b.produkt, 80), b.osobno === true);
      if (r.ok) odswiezPoZmianieStanu();
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    // Produkt bez powiązanych ofert: szukamy jego aktywnych ofert na Allegro (nazwa + zdjęcie).
    if (b.akcja === "powiaz") {
      if (!allegroSkonfigurowany() || !(await czyPolaczony())) return Response.json({ ok: false, blad: "Sklep nie jest połączony z Allegro." }, { status: 409 });
      const r = await powiazZAllegro(sb, tekst(b.produkt, 80));
      return Response.json(r, { status: r.ok ? 200 : 400 });
    }
    // Produkty ze stanem, ale bez żadnej powiązanej oferty (stan nie jest synchronizowany) — lista i powiązanie partiami.
    if (b.akcja === "bez-ofert") return Response.json({ ok: true, produkty: await produktyBezOfert(sb) });
    if (b.akcja === "powiaz-wiele") {
      if (!allegroSkonfigurowany() || !(await czyPolaczony())) return Response.json({ ok: false, blad: "Sklep nie jest połączony z Allegro." }, { status: 409 });
      const ids = Array.isArray(b.ids) ? b.ids.map((x: unknown) => tekst(x, 80)).filter(Boolean) : [];
      return Response.json({ ok: true, wyniki: await powiazWiele(sb, ids) });
    }
    // Stan 0 dla produktu, którego nie ma na Allegro (żadnej oferty) — strona zostaje, kupić się nie da.
    if (b.akcja === "zeruj") {
      const id = tekst(b.produkt, 80);
      const { data: p } = await sb.from("produkty").select("rozmiary").eq("id", id).maybeSingle();
      if (!p) return Response.json({ ok: false, blad: "Nie ma takiego produktu." }, { status: 400 });
      const roz = ((p.rozmiary ?? []) as unknown[]).map(String);
      const { error } = await sb.from("produkty").update({ stan: 0, stan_rozmiary: roz.length ? Object.fromEntries(roz.map((r) => [r, 0])) : null }).eq("id", id);
      if (error) return Response.json({ ok: false, blad: error.message }, { status: 400 });
      odswiezPoZmianieStanu([id]);
      return Response.json({ ok: true });
    }
    // Nieaktualny produkt (brak aktywnej oferty na Allegro) — ukrycie w sklepie.
    if (b.akcja === "ukryj") {
      const id = tekst(b.produkt, 80);
      const { error } = await sb.from("produkty").update({ ukryty: true }).eq("id", id);
      if (error) return Response.json({ ok: false, blad: error.message }, { status: 400 });
      odswiezPoZmianieStanu([id]);
      return Response.json({ ok: true });
    }
    if (b.akcja === "usun-oferte") {
      await pominOferte(sb, tekst(b.oferta, 40));
      return Response.json({ ok: true });
    }
    if (b.akcja === "ok") {
      const id = tekst(b.produkt, 80);
      const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_OK).maybeSingle();
      const ids = new Set<string>(((data?.wartosc as { ids?: string[] } | null)?.ids ?? []).map(String));
      ids.add(id);
      await sb.from("ustawienia").upsert({ klucz: KLUCZ_OK, wartosc: { ids: [...ids] }, zaktualizowano: new Date().toISOString() });
      return Response.json({ ok: true });
    }
    return Response.json({ ok: false, blad: "Nieznana akcja." }, { status: 400 });
  } catch (e) {
    return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd" }, { status: 500 });
  }
}
