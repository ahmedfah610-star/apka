import { sbService, supabaseWlaczony } from "@/lib/supabase";
import { stripe, stripeWlaczony, bazowyUrl } from "@/lib/platnosci";
import { p24Wlaczony, p24Rejestruj } from "@/lib/przelewy24";
import { metodaP24 } from "@/lib/metodyPlatnosci";
import { wyslijMaileZamowienia } from "@/lib/mail";
import { idZPozycji, odswiezPoZmianieStanu } from "@/lib/rewalidacja";
import { produktyPoIdSwieze } from "@/lib/produktyDb";
import { ipZadania, wLimicie, limitOdpowiedz } from "@/lib/rateLimit";
import { ZAMOWIENIA_WYLACZONE, KOMUNIKAT_PRZERWY } from "@/lib/sklep";
import { sprawdzKod, zuzyjKod } from "@/lib/kodyDb";
import { kosztDostawy, type MetodaDostawy } from "@/lib/dostawa";
import { pobierzDostawe } from "@/lib/dostawaDb";
import { kluczTestowyOk } from "@/lib/zamowienieTestowe";
import { sprawdzFakture } from "@/lib/faktura";
import { oczyscPomiar } from "@/lib/ga4Serwer";
import { UUID } from "@/lib/asystent/magazyn";

export const dynamic = "force-dynamic";

interface Pozycja {
  id: string;
  nazwa: string;
  cena: number;
  ilosc: number;
  rozmiar?: string;
  kolor?: string | null; // z katalogu na serwerze — każdy kolor to osobny produkt, w zamówieniu musi być widać który
  zdjecie?: string | null; // miniatura w panelu i mailu — od razu widać, którą rzecz spakować
}
interface Body {
  pozycje: Pozycja[];
  dostawa: number;
  metoda: string;
  metodaId?: string; // id sposobu dostawy — koszt liczony z cennika na serwerze
  klient?: Record<string, unknown>;
  kod?: string;
  test?: string; // klucz zamówienia testowego (bez płatności) — patrz zamowienieTestowe.ts
  faktura?: unknown; // dane do faktury (null/brak = bez faktury) — lib/faktura.ts
  pomiar?: unknown; // identyfikatory GA / kliknięcia reklamy do zgłoszenia zakupu z serwera — lib/ga4Serwer.ts
  zrodlo?: string; // „kup-teraz” = zamówienie z przycisku przy produkcie (z pominięciem koszyka)
  doradca?: unknown; // test A/B doradcy AI: grupa, czy z niego korzystał, id rozmowy
  platnosc?: unknown; // metoda wybrana w sklepie (lib/metodyPlatnosci) — P24 otwiera ją od razu
}

/** Test A/B doradcy AI — tylko znane wartości (do panelu „Doradca AI”). */
function oczyscDoradce(we: unknown): { grupa: string; uzyl?: true; rozmowa?: string } | undefined {
  const d = (we ?? {}) as { grupa?: unknown; uzyl?: unknown; rozmowa?: unknown };
  if (d.grupa !== "z" && d.grupa !== "bez" && d.grupa !== "wymuszona") return undefined;
  return {
    grupa: d.grupa,
    ...(d.uzyl === true ? { uzyl: true as const } : {}),
    ...(typeof d.rozmowa === "string" && UUID.test(d.rozmowa) ? { rozmowa: d.rozmowa } : {}),
  };
}

const POLA_KLIENTA: Record<string, number> = {
  imie: 120, email: 160, telefon: 30, adres: 200, miasto: 80, kod: 12,
  paczkomat: 40, paczkomatOpis: 240, punkt: 60, punktOpis: 240, uwagi: 500,
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function daneKlienta(we: unknown, metoda: MetodaDostawy): { klient: Record<string, string | undefined> } | { blad: string } {
  const z = (we ?? {}) as Record<string, unknown>;
  const k: Record<string, string | undefined> = {};
  for (const [pole, max] of Object.entries(POLA_KLIENTA)) {
    const v = typeof z[pole] === "string" ? (z[pole] as string).replace(/[<>]/g, "").trim().slice(0, max) : "";
    k[pole] = v || undefined;
  }
  if (!k.imie) return { blad: "Podaj imię i nazwisko." };
  if (!k.email || !EMAIL.test(k.email)) return { blad: "Podaj prawidłowy adres e-mail." };
  if (metoda.paczkomat && !k.paczkomat) return { blad: "Wybierz paczkomat InPost." };
  if (metoda.punkt && !k.punkt) return { blad: "Wybierz punkt odbioru." };
  if (!metoda.paczkomat && !metoda.punkt && (!k.adres || !k.miasto || !k.kod)) return { blad: "Uzupełnij adres dostawy." };
  return { klient: k };
}

export async function POST(req: Request) {
  // Przerwa techniczna — zamówienia wstrzymane.
  if (ZAMOWIENIA_WYLACZONE) return Response.json({ ok: false, blad: KOMUNIKAT_PRZERWY }, { status: 503 });
  // Limit składania zamówień z jednego IP (ochrona przed zalewem/nadużyciem).
  if (!wLimicie(`checkout:${ipZadania(req)}`, 15, 60 * 1000)) return limitOdpowiedz();

  const b = (await req.json().catch(() => ({}))) as Body;
  const wejscie = Array.isArray(b.pozycje) ? b.pozycje.slice(0, 50) : [];
  if (wejscie.length === 0) return Response.json({ ok: false, blad: "Pusty koszyk" }, { status: 400 });

  // ── Ceny i nazwy pobierane z KATALOGU SERWERA, nie z danych klienta ──
  // Uniemożliwia manipulację ceną w żądaniu (np. "cena: 0.01").
  const katalog = await produktyPoIdSwieze(wejscie.map((w) => String(w?.id ?? "")));
  const cennik = new Map(katalog.map((p) => [p.id, p]));
  const pozycje: Pozycja[] = [];
  const zamawiane = new Map<string, number>(); // produkt|rozmiar → łącznie sztuk w koszyku
  for (const w of wejscie) {
    const prod = cennik.get(String(w.id));
    if (!prod) {
      // Produkt zniknął ze sklepu (ukryty, zakończony na Allegro) — nie pomijamy go po cichu: klient widział go
      // w koszyku razem z wyższą kwotą, a zapłaciłby za mniej rzeczy, niż myśli. Prosimy o usunięcie.
      const nazwa = typeof w?.nazwa === "string" ? w.nazwa.replace(/[<>]/g, "").trim().slice(0, 80) : "";
      return Response.json(
        { ok: false, blad: `${nazwa ? `Produkt „${nazwa}”` : "Jeden z produktów w koszyku"} nie jest już dostępny. Usuń go z koszyka.` },
        { status: 409 },
      );
    }
    const ilosc = Math.max(1, Math.min(99, Math.floor(Number(w.ilosc) || 1)));
    // Rozmiar musi istnieć, a sztuk musi wystarczyć (stan z bazy, nie z przeglądarki).
    const rozmiar = typeof w.rozmiar === "string" ? w.rozmiar.slice(0, 20) : undefined;
    const maRozmiary = (prod.rozmiary ?? []).length > 0;
    if (maRozmiary && (!rozmiar || !(prod.rozmiary ?? []).map(String).includes(rozmiar))) {
      return Response.json({ ok: false, blad: `Wybierz dostępny rozmiar: ${prod.nazwa}.` }, { status: 400 });
    }
    const klucz = `${prod.id}|${maRozmiary ? rozmiar : ""}`;
    const lacznie = (zamawiane.get(klucz) ?? 0) + ilosc;
    zamawiane.set(klucz, lacznie);
    const dostepne = maRozmiary ? prod.stanRozmiary?.[rozmiar!] : prod.stan;
    if (typeof dostepne === "number" && lacznie > dostepne) {
      const co = `${prod.nazwa}${maRozmiary ? ` (rozm. ${rozmiar})` : ""}`;
      return Response.json(
        { ok: false, blad: dostepne > 0 ? `${co}: dostępne tylko ${dostepne} szt.` : `${co} jest już wyprzedany. Usuń go z koszyka.` },
        { status: 409 },
      );
    }
    pozycje.push({
      id: prod.id,
      nazwa: prod.nazwa,
      cena: prod.cena, // ← cena z serwera
      ilosc,
      rozmiar: maRozmiary ? rozmiar : undefined,
      kolor: prod.kolor ?? null,
      zdjecie: prod.zdjecie ?? null,
    });
  }
  if (pozycje.length === 0) return Response.json({ ok: false, blad: "Produkty są niedostępne." }, { status: 400 });
  // Błąd zapisu w bazie: szczegóły tylko w logach serwera, klient dostaje zwykły komunikat.
  const bladZapisu = (e: { message?: string } | null | undefined) => {
    console.error(`[checkout] zapis zamówienia nieudany: ${e?.message ?? "brak danych"}`);
    return Response.json({ ok: false, blad: "Nie udało się zapisać zamówienia. Spróbuj ponownie za chwilę." }, { status: 500 });
  };

  // Kwoty liczone po stronie serwera. Dostawa z cennika ustawionego w sklepie
  // (próg darmowej dostawy jak w koszyku); bez metodaId — kwota ograniczona do rozsądnego zakresu.
  const grosze = (n: number) => Math.round(n * 100) / 100; // bez „59.980000000000004” w bazie
  const suma = grosze(pozycje.reduce((s, p) => s + p.cena * p.ilosc, 0));
  const ustawieniaDostawy = await pobierzDostawe();
  const metodaDostawy = ustawieniaDostawy.metody.find((m) => m.id === b.metodaId && m.aktywna !== false);
  // Koszt dostawy wyłącznie z cennika sklepu — bez metody nie ma zamówienia (wcześniej kwotę
  // dostawy dało się podać w żądaniu, np. 0 zł).
  if (!metodaDostawy) return Response.json({ ok: false, blad: "Wybierz sposób dostawy." }, { status: 400 });
  const dostawa = kosztDostawy(metodaDostawy, suma, ustawieniaDostawy.darmowaOd);
  // Nazwa sposobu dostawy z cennika (nie z żądania) — po niej pakujemy i nadajemy paczkę.
  const metoda = `${metodaDostawy.nazwa} · Przelewy24`;

  // Kod rabatowy — walidacja i naliczenie rabatu po stronie serwera.
  let rabat = 0;
  let kodRabatowy: string | null = null;
  if (b.kod && b.kod.trim()) {
    const w = await sprawdzKod(
      b.kod,
      suma,
      typeof b.klient?.email === "string" ? b.klient.email : undefined,
      typeof b.klient?.telefon === "string" ? b.klient.telefon : "",
    );
    if (w.ok && w.rabat) {
      rabat = w.rabat;
      kodRabatowy = w.kod!.kod;
    } else if (!w.ok) {
      // Kod nieważny dla tego zamówienia (promocja skończyła się w trakcie zamawiania, kod powitalny
      // już użyty na ten e-mail…) — mówimy o tym klientowi, zamiast po cichu pobrać pełną kwotę,
      // wyższą niż ta, którą widział na ekranie.
      return Response.json({ ok: false, blad: `${w.blad ?? "Nieprawidłowy kod."} Usuń kod lub wpisz inny.` }, { status: 400 });
    }
  }
  const razem = grosze(Math.max(0, suma - rabat) + dostawa);

  // Dane klienta — tylko znane pola, przycięte, bez znaczników; wymagane zależnie od metody dostawy.
  const dk = daneKlienta(b.klient, metodaDostawy);
  if ("blad" in dk) return Response.json({ ok: false, blad: dk.blad }, { status: 400 });
  // Faktura — sprawdzana PRZED zapisem i płatnością: błędne dane nie tworzą zamówienia.
  const fv = sprawdzFakture(b.faktura);
  if (!fv.ok) return Response.json({ ok: false, blad: fv.blad }, { status: 400 });
  const test = b.test ? await kluczTestowyOk(b.test) : false;
  const pomiar = oczyscPomiar(b.pomiar);
  const klient = {
    ...dk.klient,
    ...(fv.faktura ? { faktura: fv.faktura } : {}),
    ...(pomiar ? { pomiar } : {}),
    test: test || undefined,
    // Tylko znana wartość — do panelu i porównania, ile sprzedaje „Kup teraz”.
    zrodlo: b.zrodlo === "kup-teraz" ? "kup-teraz" : undefined,
    doradca: oczyscDoradce(b.doradca),
  };

  // ── Płatność online (Przelewy24) — priorytet, wymaga bazy do zapisu ──
  if (!test && p24Wlaczony() && supabaseWlaczony()) {
    const sb = sbService();
    if (!sb) return Response.json({ ok: false, blad: "Błąd konfiguracji" }, { status: 500 });

    // 1) Zapis zamówienia jako oczekującego (bez zdejmowania stanu).
    const { data, error } = await sb
      .from("zamowienia")
      .insert({ pozycje, suma, dostawa, razem, metoda, klient, status: "oczekuje_na_platnosc", kod_rabatowy: kodRabatowy, rabat })
      .select("id")
      .single();
    if (error || !data) return bladZapisu(error);
    const zamowienieId = data.id as string;

    // 2) Rejestracja transakcji w Przelewy24 → URL do przekierowania.
    const baza = bazowyUrl(req);
    const rej = await p24Rejestruj({
      sessionId: zamowienieId,
      amount: Math.round(razem * 100),
      email: dk.klient.email ?? "",
      description: `Zamowienie ${zamowienieId.slice(0, 8)} - bobas-shopping`,
      urlReturn: `${baza}/zamowienie/dziekujemy?zamowienie=${zamowienieId}`,
      urlStatus: `${baza}/api/platnosc/p24/webhook`,
      method: metodaP24(b.platnosc),
    });
    if (!rej.ok || !rej.url) return Response.json({ ok: false, blad: rej.blad || "Błąd płatności" }, { status: 500 });

    await sb.from("zamowienia").update({ platnosc_id: zamowienieId }).eq("id", zamowienieId);
    return Response.json({ ok: true, url: rej.url, id: zamowienieId });
  }

  // ── Płatność online (Stripe) — wymaga też bazy do zapisu zamówienia ──
  if (!test && stripeWlaczony() && supabaseWlaczony()) {
    const sb = sbService();
    const sk = stripe();
    if (!sb || !sk) return Response.json({ ok: false, blad: "Błąd konfiguracji" }, { status: 500 });

    // 1) Zapis zamówienia jako oczekującego (bez zdejmowania stanu).
    const { data, error } = await sb
      .from("zamowienia")
      .insert({ pozycje, suma, dostawa, razem, metoda, klient, status: "oczekuje_na_platnosc", kod_rabatowy: kodRabatowy, rabat })
      .select("id")
      .single();
    if (error || !data) return bladZapisu(error);
    const zamowienieId = data.id as string;

    // 2) Sesja Stripe Checkout (BLIK, Przelewy24, karta).
    const baza = bazowyUrl(req);
    const line_items = pozycje.map((p) => ({
      quantity: p.ilosc,
      price_data: {
        currency: "pln",
        unit_amount: Math.round(p.cena * 100),
        product_data: { name: `${p.nazwa}${p.rozmiar ? ` (rozm. ${p.rozmiar})` : ""}` },
      },
    }));
    if (dostawa > 0) {
      line_items.push({
        quantity: 1,
        price_data: { currency: "pln", unit_amount: Math.round(dostawa * 100), product_data: { name: `Dostawa — ${metodaDostawy.nazwa}` } },
      });
    }

    // Rabat jako jednorazowy kupon Stripe (nie wolno dodać ujemnej pozycji).
    let discounts: { coupon: string }[] | undefined;
    if (rabat > 0) {
      const kupon = await sk.coupons.create({ amount_off: Math.round(rabat * 100), currency: "pln", duration: "once", name: kodRabatowy || "Rabat" });
      discounts = [{ coupon: kupon.id }];
    }

    try {
      const sesja = await sk.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card", "blik", "p24"],
        line_items,
        ...(discounts ? { discounts } : {}),
        customer_email: dk.klient.email,
        metadata: { zamowienie_id: zamowienieId },
        success_url: `${baza}/zamowienie/dziekujemy?zamowienie=${zamowienieId}`,
        cancel_url: `${baza}/zamowienie`,
      });
      await sb.from("zamowienia").update({ platnosc_id: sesja.id }).eq("id", zamowienieId);
      return Response.json({ ok: true, url: sesja.url });
    } catch (e) {
      return Response.json({ ok: false, blad: e instanceof Error ? e.message : "Błąd płatności" }, { status: 500 });
    }
  }

  // ── Tryb bez płatności online: zapis + zdjęcie stanu od razu (demo/na próbę) ──
  if (supabaseWlaczony()) {
    const sb = sbService();
    if (sb) {
      const { data, error } = await sb.rpc("zloz_zamowienie", {
        p_pozycje: pozycje,
        p_suma: suma,
        p_dostawa: dostawa,
        p_razem: razem,
        p_metoda: metoda,
        p_klient: klient,
      });
      if (error) return bladZapisu(error);
      // Zapamiętaj kod + rabat na zamówieniu i policz użycie (płatność od razu).
      if (kodRabatowy) {
        await sb.from("zamowienia").update({ kod_rabatowy: kodRabatowy, rabat }).eq("id", String(data));
        await zuzyjKod(kodRabatowy);
      }
      odswiezPoZmianieStanu(idZPozycji(pozycje));
      await wyslijMaileZamowienia({
        id: String(data),
        pozycje,
        razem,
        dostawa,
        rabat,
        kod: kodRabatowy,
        metoda,
        klient: klient as never,
      });
      return Response.json({ ok: true, id: data });
    }
  }

  // Brak bazy — czysta atrapa.
  return Response.json({ ok: true, demo: true });
}
