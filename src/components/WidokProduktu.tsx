import Link from "next/link";
import { Nawigacja } from "@/components/Nawigacja";
import { InformacjeSprzedajacego } from "@/components/InformacjeSprzedajacego";
import { KartaProduktu } from "@/components/KartaProduktu";
import { PanelZakupu } from "@/components/PanelZakupu";
import { OstatnioOgladane } from "@/components/OstatnioOgladane";
import { Opinie } from "@/components/Opinie";
import { OpisWariantu, type OpisGotowy } from "@/components/OpisWariantu";
import { Stopka } from "@/components/Stopka";
import { KATEGORIE_LABEL, opisProduktu, type Produkt } from "@/data/produkty";
import { kluczWariantu, zwinWarianty } from "@/lib/warianty";
import { nizszeNaglowki, zdjeciaOpisuZGalerii } from "@/lib/opis";
import { zdjecie } from "@/lib/zdjecia";
import { OPIS_KLASA } from "@/lib/opisStyl";
import { kandydaciDoKompletu } from "@/lib/doKompletu";
import { kolekcjaMeska } from "@/data/kolekcje";


/** Opis produktu przygotowany na serwerze (zdjęcia z galerii, niższe nagłówki). */
function opisGotowy(x: Produkt): OpisGotowy {
  // Galeria zastąpiona w panelu własnymi zdjęciami → te same zdjęcia w opisie (zamiast starych z Allegro).
  const zGalerii = (h: string | null | undefined) => zdjeciaOpisuZGalerii(h, x.zdjecia?.length ? x.zdjecia : [x.zdjecie], (u) => zdjecie(u, "s1024"));
  if (x.opisRozmiary && Object.keys(x.opisRozmiary).length)
    return {
      rodzaj: "rozmiary",
      opisy: Object.fromEntries(Object.entries(x.opisRozmiary).map(([r, h]) => [r, nizszeNaglowki(zGalerii(h)) ?? ""])),
      rozmiary: x.rozmiary ?? [],
      domyslny: nizszeNaglowki(zGalerii(x.opisHtml)),
    };
  if (x.opisHtml) return { rodzaj: "html", html: nizszeNaglowki(zGalerii(x.opisHtml)) ?? "" };
  return { rodzaj: "tekst", tekst: opisProduktu(x) };
}

export function WidokProduktu({ produkt, wszystkie, rodzinaPelna = [] }: { produkt: Produkt; wszystkie: Produkt[]; rodzinaPelna?: Produkt[] }) {
  // Klucz rodziny z katalogu (liczony dla całości) — ten sam, co na liście. Produkt z bazy
  // czytany osobno nie zna swojej rodziny, więc przenosimy ją z wpisu w katalogu.
  const p: Produkt = { ...produkt, rodzina: wszystkie.find((x) => x.id === produkt.id)?.rodzina ?? produkt.rodzina };
  const kluczTego = kluczWariantu(p);
  const kolMeska = kolekcjaMeska(p);
  // Rodzina wariantów koloru (ten sam model) — bieżący produkt zawsze w środku; inne kolory pełne (z opisem), gdy są.
  const pelne = new Map(rodzinaPelna.map((x) => [x.id, x]));
  const rodzina = [p, ...wszystkie.filter((x) => x.id !== p.id && kluczWariantu(x) === kluczTego).map((x) => (pelne.has(x.id) ? { ...pelne.get(x.id)!, rodzina: x.rodzina } : x))];
  // Opis każdego koloru gotowy do pokazania (przełącza się razem z kolorem w panelu zakupu).
  const opisy: Record<string, OpisGotowy> = Object.fromEntries(rodzina.filter((x) => x.id === p.id || pelne.has(x.id)).map((x) => [x.id, opisGotowy(x)]));
  const podobne = zwinWarianty(wszystkie.filter((x) => x.kategoria === p.kategoria && kluczWariantu(x) !== kluczTego))
    .map((z) => z.produkt)
    .slice(0, 4);

  return (
    <div className="overflow-x-clip pb-[76px] md:pb-0">
      <Nawigacja aktywna="produkty" />

      {/* Na telefonie bez okruszków — nazwa i cena mieszczą się wtedy na pierwszym ekranie (okruszki zostają w danych dla Google). */}
      <div className="mx-auto hidden max-w-content px-4 py-2.5 md:block md:px-12 md:pb-6 md:pt-6">
        <p className="truncate text-[13px] text-ink-2">
          <Link href="/produkty" className="no-underline hover:text-akcent">
            Produkty
          </Link>{" "}
          /{" "}
          <Link href={`/produkty?kategoria=${p.kategoria}`} className="no-underline hover:text-akcent">
            {KATEGORIE_LABEL[p.kategoria]}
          </Link>{" "}
          {kolMeska ? (
            <>
              /{" "}
              <Link href={`/kolekcje/${kolMeska.slug}`} className="no-underline hover:text-akcent">
                {kolMeska.h1}
              </Link>{" "}
            </>
          ) : null}
          <span className="hidden md:inline">/ <span className="text-ink">{p.nazwa}</span></span>
        </p>
      </div>

      <div className="mx-auto max-w-content pb-8 md:px-12 md:pb-20">
        <PanelZakupu warianty={rodzina} startId={p.id} doKompletu={kandydaciDoKompletu(p, wszystkie)} />
      </div>

      {/* Pełny opis — osobna, pełnowymiarowa sekcja (zdjęcia wyśrodkowane i wyrównane). */}
      <section className="border-t border-linia px-4 py-8 md:px-12 md:py-14">
        <div className="mx-auto max-w-3xl">
          <h2 className="mb-4 text-[20px] font-extrabold tracking-tight md:mb-6 md:text-[22px]">Opis produktu</h2>
          <OpisWariantu opisy={opisy} startId={p.id} klasa={OPIS_KLASA} />
          <InformacjeSprzedajacego />
        </div>
      </section>

      <Opinie produktId={p.id} />

      {podobne.length > 0 ? (
        <section className="px-4 pb-12 pt-8 md:px-12 md:pb-20 md:pt-0">
          <div className="mx-auto max-w-content">
            <h2 className="mb-4 text-[20px] font-extrabold tracking-tight md:mb-8 md:text-[22px]">Zobacz też</h2>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-5 md:grid-cols-4 md:gap-x-6 md:gap-y-8">
              {podobne.map((x) => (
                <KartaProduktu key={x.id} produkt={x} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <OstatnioOgladane aktualnyId={p.id} />

      <Stopka />
    </div>
  );
}
