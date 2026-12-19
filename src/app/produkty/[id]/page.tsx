import { urlProduktu } from "@/lib/adresProduktu";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { WidokProduktu } from "@/components/WidokProduktu";
import { KATEGORIE_LABEL, opisProduktu, type Produkt } from "@/data/produkty";
import { katalogWidoczny, naSprzedaz, produktyPelneDb, znajdzProduktDb } from "@/lib/produktyDb";
import { kluczWariantu } from "@/lib/warianty";
import { pobierzOpinie, agregat, type Opinia } from "@/lib/opinieDb";
import { najtanszaDostawa } from "@/lib/dostawa";
import { pobierzDostawe } from "@/lib/dostawaDb";
import { BAZA_URL, NAZWA_SKLEPU, jsonLd, opisMetaProduktu } from "@/lib/seo";
import { rozmiaryNaStanie } from "@/lib/hitTygodnia";
import { kolekcjaMeska } from "@/data/kolekcje";

// Zasady dostawy i zwrotu wg schema.org (wymagane przez Google Merchant listings).
// Cena = najtańsza widoczna dostawa z ustawień sklepu.
const szczegolyWysylki = (najtansza: number) => ({
  "@type": "OfferShippingDetails",
  shippingRate: { "@type": "MonetaryAmount", value: najtansza.toFixed(2), currency: "PLN" },
  shippingDestination: { "@type": "DefinedRegion", addressCountry: "PL" },
  deliveryTime: {
    "@type": "ShippingDeliveryTime",
    handlingTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 2, unitCode: "DAY" },
    transitTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 2, unitCode: "DAY" },
  },
});

const RETURN_POLICY = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "PL",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: 14,
  returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/ReturnShippingFees",
};

// Strona produktu czytana z bazy przy żądaniu (świeże ceny/stany, także dla
// pozycji dodanych w panelu). Bez bazy — fallback do katalogu z kodu.
// ISR: karta produktu cache'owana i odświeżana co 5 minut.
export const revalidate = 43200; // 12 h — zmiany stanów/cen odświeżają kartę od razu (lib/rewalidacja); rzadziej = mniej transferu z bazy, gdy roboty chodzą po sklepie

// Bez tej funkcji Next 14 renderuje kartę dynamicznie przy KAŻDYM wejściu (ignorując revalidate)
// — z pobraniem całego katalogu, co po „zimnym starcie" trwało nawet ~20 s. Pusta lista =
// karty generowane przy pierwszym wejściu i trzymane w cache (ISR), odświeżane co 5 min
// oraz od razu po sprzedaży / synchronizacji / edycji (odswiezPoZmianieStanu).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const p = await znajdzProduktDb(params.id);
  if (!p) return { title: "Produkt niedostępny", robots: { index: false, follow: true } };
  // Ukryta karta (wycofana albo scalona bez widocznego celu) — nie do indeksu Google.
  // Całkiem wyprzedana — strona działa (link, „Powiadom mnie”), ale bez indeksu, dopóki nie wróci rozmiar.
  const ukryta = !!p.ukryty || !naSprzedaz(p);
  const zdjecia = (p.zdjecia?.length ? p.zdjecia : p.zdjecie ? [p.zdjecie] : []).slice(0, 4);
  const opis = opisMetaProduktu(p, rozmiaryNaStanie(p).filter(Boolean));
  return {
    title: tytulSeo(p),
    description: opis,
    alternates: { canonical: urlProduktu(p) },
    ...(ukryta ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "website",
      title: tytulSeo(p),
      description: opis,
      url: `${BAZA_URL}${urlProduktu(p)}`,
      images: zdjecia.map((u) => ({ url: u })),
    },
    twitter: { card: "summary_large_image", title: p.nazwa, description: opis, images: zdjecia },
  };
}

/** Tytuł w Google: nazwa + kolor (gdy nie ma go w nazwie) + kategoria — pod jedną nazwą jest często kilka
 *  kolorów, a powtórzone tytuły Google traktuje jak duplikaty. Na stronie sklepu nic się nie zmienia. */
function tytulSeo(p: Produkt): string {
  const kolor = (p.kolor ?? "").trim();
  const bezNawiasu = kolor.replace(/\s*\(.*\)\s*/, "").toLowerCase();
  // Kolor już w nazwie (też w innej formie: „czarna” przy kolorze „czarny”, „biała” przy „biały”) — nie powtarzamy.
  const rdzen = bezNawiasu.length > 4 ? bezNawiasu.slice(0, -1) : bezNawiasu;
  const pokaz = kolor && !/^(inny|wielokolorowy)$/i.test(kolor) && !p.nazwa.toLowerCase().includes(rdzen);
  return `${p.nazwa}${pokaz ? ` – ${kolor}` : ""} — ${KATEGORIE_LABEL[p.kategoria]}`;
}

/** Widoczna karta na końcu łańcucha scaleń (dubel → dubel → karta), albo null. */
async function celScalenia(p: Produkt): Promise<Produkt | null> {
  let id = p.scalonyDo;
  for (let i = 0; id && i < 5; i++) {
    const c = await znajdzProduktDb(id);
    if (!c) return null;
    if (!c.ukryty) return c;
    id = c.scalonyDo;
  }
  return null;
}

function daneProduktu(p: Produkt, opinie: Opinia[], najtanszaDostawaZl: number) {
  const kolMeska = kolekcjaMeska(p);
  const zdjecia = p.zdjecia?.length ? p.zdjecia : p.zdjecie ? [p.zdjecie] : [];
  const dostepny = p.stan === undefined || p.stan === null || p.stan > 0;
  const ag = agregat(opinie);
  // aggregateRating + review dodajemy WYŁĄCZNIE, gdy są prawdziwe opinie
  // (wymóg wytycznych Google — bez zmyślonych ocen).
  const oceny =
    ag.liczba > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: ag.srednia,
            reviewCount: ag.liczba,
            bestRating: 5,
            worstRating: 1,
          },
          review: opinie.slice(0, 5).map((o) => ({
            "@type": "Review",
            author: { "@type": "Person", name: o.imie },
            datePublished: o.utworzono,
            reviewRating: { "@type": "Rating", ratingValue: o.ocena, bestRating: 5, worstRating: 1 },
            ...(o.tresc ? { reviewBody: o.tresc } : {}),
          })),
        }
      : {};
  return [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: p.nazwa,
      image: zdjecia,
      description: opisProduktu(p),
      brand: { "@type": "Brand", name: NAZWA_SKLEPU },
      category: KATEGORIE_LABEL[p.kategoria],
      ...oceny,
      offers: {
        "@type": "Offer",
        priceCurrency: "PLN",
        price: p.cena.toFixed(2),
        availability: dostepny ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        itemCondition: "https://schema.org/NewCondition",
        url: `${BAZA_URL}${urlProduktu(p)}`,
        seller: { "@type": "Organization", name: NAZWA_SKLEPU },
        shippingDetails: szczegolyWysylki(najtanszaDostawaZl),
        hasMerchantReturnPolicy: RETURN_POLICY,
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Produkty", item: `${BAZA_URL}/produkty` },
        { "@type": "ListItem", position: 2, name: KATEGORIE_LABEL[p.kategoria], item: `${BAZA_URL}/produkty?kategoria=${p.kategoria}` },
        ...(kolMeska ? [{ "@type": "ListItem", position: 3, name: kolMeska.h1, item: `${BAZA_URL}/kolekcje/${kolMeska.slug}` }] : []),
        { "@type": "ListItem", position: kolMeska ? 4 : 3, name: p.nazwa, item: `${BAZA_URL}${urlProduktu(p)}` },
      ],
    },
  ];
}

export default async function StronaProduktu({ params }: { params: { id: string } }) {
  const [p, wszystkie] = await Promise.all([znajdzProduktDb(params.id), katalogWidoczny()]);

  if (!p) notFound(); // prawidłowy status 404 (bez soft-404) + nasza strona 404
  // Dubel scalony w panelu → stały adres prowadzi do produktu, do którego go scalono (także przez kilka scaleń).
  const cel = await celScalenia(p);
  if (cel) permanentRedirect(urlProduktu(cel));

  // Inne kolory tego modelu — pełne (z opisem), żeby opis zmieniał się razem z wybranym kolorem.
  const klucz = kluczWariantu({ ...p, rodzina: wszystkie.find((x) => x.id === p.id)?.rodzina ?? p.rodzina });
  const idsRodziny = wszystkie.filter((x) => x.id !== p.id && kluczWariantu(x) === klucz).map((x) => x.id);
  const [opinie, dostawa, rodzinaPelna] = await Promise.all([pobierzOpinie(p.id), pobierzDostawe(), produktyPelneDb(idsRodziny)]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(daneProduktu(p, opinie, najtanszaDostawa(dostawa)))} />
      <WidokProduktu produkt={p} wszystkie={wszystkie.filter(naSprzedaz)} rodzinaPelna={rodzinaPelna.filter(naSprzedaz)} />
    </>
  );
}
