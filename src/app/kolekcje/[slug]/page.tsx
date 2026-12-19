import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Nawigacja } from "@/components/Nawigacja";
import { Stopka } from "@/components/Stopka";
import { KartaProduktu } from "@/components/KartaProduktu";
import { KOLEKCJE, znajdzKolekcje, produktyKolekcji } from "@/data/kolekcje";
import { katalogNaSprzedaz } from "@/lib/produktyDb";
import { BAZA_URL, jsonLd } from "@/lib/seo";
import { zProgiem } from "@/lib/dostawa";
import { pobierzDostawe } from "@/lib/dostawaDb";
import { formatCena } from "@/lib/filtrowanie";
import { urlProduktu } from "@/lib/adresProduktu";
import type { Produkt } from "@/data/produkty";

/** {odCeny} w opisie → najniższa cena dostępnego produktu z kolekcji („39,99 zł”); bez produktów — fraza znika. */
function zCena(tekst: string, produkty: Produkt[]): string {
  if (!tekst.includes("{odCeny}")) return tekst;
  const ceny = produkty.filter((p) => p.stan !== 0 && p.cena > 0).map((p) => p.cena);
  if (!ceny.length) return tekst.replace(/\s*[—–-]?\s*od \{odCeny\}/g, "").replace("{odCeny}", "");
  return tekst.replaceAll("{odCeny}", `${formatCena(Math.min(...ceny))} zł`);
}

// ISR — treść statyczna, produkty odświeżane co 5 minut.
export const revalidate = 900;

export function generateStaticParams() {
  return KOLEKCJE.map((k) => ({ slug: k.slug }));
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const k = znajdzKolekcje(params.slug);
  if (!k) return { title: "Kolekcja" };
  const opis = k.opis.includes("{odCeny}") ? zCena(k.opis, produktyKolekcji(await katalogNaSprzedaz(), k)) : k.opis;
  return {
    title: k.tytul,
    description: opis,
    alternates: { canonical: `/kolekcje/${k.slug}` },
    openGraph: { title: `${k.tytul} — bobas-shopping`, description: opis, url: `${BAZA_URL}/kolekcje/${k.slug}` },
  };
}

export default async function StronaKolekcji({ params }: { params: { slug: string } }) {
  const kol = znajdzKolekcje(params.slug);
  if (!kol) notFound();

  const [katalog, { darmowaOd }] = await Promise.all([katalogNaSprzedaz(), pobierzDostawe()]);
  const faq = kol.faq.map((f) => ({ q: f.q, a: zProgiem(f.a, darmowaOd) }));
  const produkty = produktyKolekcji(katalog, kol);
  const krotko = zCena(kol.krotko, produkty);
  const podkolekcje = (kol.podkolekcje ?? []).map((slug) => KOLEKCJE.find((k) => k.slug === slug)).filter((k): k is (typeof KOLEKCJE)[number] => !!k);

  // Pozostałe kolekcje do linkowania wewnętrznego.
  // Najpierw kolekcje z tego samego działu (np. męskie przy męskich).
  const pozostale = KOLEKCJE.filter((k) => k.slug !== kol.slug);
  // Kolekcje prezentowe najpierw linkują do siebie nawzajem.
  const ranga = (k: (typeof KOLEKCJE)[number]) => (kol.grupa && k.grupa === kol.grupa ? 2 : k.kategoria === kol.kategoria ? 1 : 0);
  const inne = [...pozostale].sort((a, b) => ranga(b) - ranga(a)).slice(0, 8);

  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Produkty", item: `${BAZA_URL}/produkty` },
        { "@type": "ListItem", position: 2, name: kol.h1, item: `${BAZA_URL}/kolekcje/${kol.slug}` },
      ],
    },
    // Lista produktów kolekcji (Google łatwiej łączy stronę z kartami produktów).
    ...(produkty.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: kol.h1,
            numberOfItems: produkty.length,
            itemListElement: produkty.slice(0, 30).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${BAZA_URL}${urlProduktu(p)}`, name: p.nazwa })),
          },
        ]
      : []),
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  return (
    <div className="overflow-x-clip">
      <Nawigacja aktywna="produkty" />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />

      <div className="mx-auto max-w-content px-6 pb-4 pt-11 md:px-12">
        <nav className="mb-3 text-[12.5px] text-ink-2">
          <Link href="/produkty" className="no-underline hover:text-akcent">Produkty</Link> / <span className="text-ink">{kol.h1}</span>
        </nav>
        <h1 className="mb-3 text-[32px] font-extrabold tracking-tight md:text-[40px]">{kol.h1}</h1>
        <p className="mb-2 max-w-3xl text-[15.5px] leading-relaxed text-ink-2">{krotko}</p>
        {podkolekcje.length ? (
          <div className="mb-3 mt-4 flex flex-wrap gap-2">
            {podkolekcje.map((k) => (
              <Link
                key={k.slug}
                href={`/kolekcje/${k.slug}`}
                className="rounded-full border border-linia-2 bg-white px-4 py-2 text-[13.5px] font-medium text-ink no-underline transition-colors hover:border-ink hover:bg-szary"
              >
                {k.h1}
              </Link>
            ))}
          </div>
        ) : null}
        <p className="mb-7 text-[14px] text-ink-2">{produkty.length} {produkty.length === 1 ? "produkt" : "produktów"}</p>
      </div>

      <div className="mx-auto max-w-content px-6 pb-16 md:px-12">
        {produkty.length > 0 ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
            {produkty.map((p) => (
              <KartaProduktu key={p.id} produkt={p} />
            ))}
          </div>
        ) : (
          <div className="py-10 text-center text-ink-2">
            <p className="mb-4 text-[15px]">Chwilowo brak produktów w tej kolekcji.</p>
            <Link href="/produkty" className="rounded-lg inline-block bg-ink px-6 py-3 text-[14.5px] font-bold text-white no-underline hover:bg-akcent">
              Zobacz wszystkie produkty
            </Link>
          </div>
        )}
      </div>

      {/* Dłuższy opis kolekcji (treść dla Google) — pod produktami, żeby klient od razu widział towar */}
      <section className="px-6 pb-12 md:px-12">
        <div className="mx-auto max-w-content border-t border-linia pt-10">
          <h2 className="mb-3 text-[20px] font-bold tracking-tight">O kolekcji: {kol.h1.toLowerCase()}</h2>
          <p className="max-w-3xl text-[15px] leading-relaxed text-ink-2">{kol.wstep}</p>
        </div>
      </section>

      {/* FAQ — także jako dane strukturalne (rich results) */}
      <section className="px-6 pb-16 md:px-12">
        <div className="mx-auto max-w-content">
          <h2 className="mb-5 text-[20px] font-bold tracking-tight">Najczęstsze pytania</h2>
          <div className="flex flex-col divide-y divide-linia border-y border-linia">
            {faq.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold">
                  {f.q}
                  <span className="text-ink-2 transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Linkowanie wewnętrzne — inne kolekcje */}
      <section className="px-6 pb-20 md:px-12">
        <div className="mx-auto max-w-content border-t border-linia pt-10">
          <h2 className="mb-5 text-[20px] font-bold tracking-tight">Zobacz też</h2>
          <div className="flex flex-wrap gap-2.5">
            {inne.map((k) => (
              <Link
                key={k.slug}
                href={`/kolekcje/${k.slug}`}
                className="rounded-full border border-linia-2 px-4 py-2 text-[13.5px] font-medium text-ink no-underline transition-colors hover:border-ink hover:bg-szary"
              >
                {k.h1}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Stopka />
    </div>
  );
}
