import { StronaInfo } from "@/components/StronaInfo";
import { jsonLd } from "@/lib/seo";
import { zProgiem } from "@/lib/dostawa";
import { pobierzDostawe } from "@/lib/dostawaDb";
import { PYTANIA_FAQ as PYTANIA } from "@/lib/faq";

export const metadata = {
  alternates: { canonical: "/faq" },
  title: "FAQ — najczęstsze pytania",
  description: "Jak dobrać rozmiar, ile trwa wysyłka, jak zrobić zwrot? Krótkie odpowiedzi na najczęstsze pytania o zakupy w bobas-shopping — sprawdź, zanim zamówisz.",
};

// Próg darmowej dostawy edytowany w trybie edycji sklepu.
export const revalidate = 600;



export default async function Faq() {
  const ustawienia = await pobierzDostawe();
  const pytania = PYTANIA.map((p) => ({ q: p.q, a: zProgiem(p.a, ustawienia.darmowaOd, ustawienia) }));
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: pytania.map((p) => ({
    "@type": "Question",
      name: p.q,
      acceptedAnswer: { "@type": "Answer", text: p.a },
    })),
  };

  return (
    <StronaInfo tytul="Najczęstsze pytania" wstep="Rozmiar, wysyłka, zwrot — wszystko, co warto wiedzieć przed zakupem, w kilku zdaniach. Nie ma tu Twojego pytania? Napisz, odpowiemy szybko.">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd)} />
      <div className="flex flex-col divide-y divide-linia border-y border-linia">
        {pytania.map((p) => (
          <details key={p.q} className="group py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold">
              {p.q}
              <span className="text-ink-2 transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{p.a}</p>
          </details>
        ))}
      </div>
    </StronaInfo>
  );
}
