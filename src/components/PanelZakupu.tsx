"use client";

import { urlProduktu } from "@/lib/adresProduktu";
import { zdjecie } from "@/lib/zdjecia";
import { useEffect, useMemo, useState } from "react";
import { DodajDoKoszyka, pozycjaPomiaru } from "@/components/DodajDoKoszyka";
import { ZapytajDoradce } from "@/components/asystent/Doradca";
import { pomiarProduktu } from "@/lib/analityka";
import { licz } from "@/lib/licznikKlient";
import { Galeria } from "@/components/Galeria";
import { TerminDostawy } from "@/components/TerminDostawy";
import { KATEGORIE_LABEL, type Produkt } from "@/data/produkty";
import { formatCena } from "@/lib/filtrowanie";
import { PromocjaProduktu } from "@/components/InfoPromocji";
import { cenaPrzedObnizka } from "@/lib/obnizka";
import { etykietaStanu } from "@/lib/dostepnosc";
import { wariantyKoloru } from "@/lib/warianty";
import { EdycjaProduktu } from "@/components/TrybAdmina";
import { ZDARZENIE_WARIANTU } from "@/components/OpisWariantu";
import { DoKompletu } from "@/components/DoKompletu";
import { useKoszyk } from "@/components/KoszykContext";
import { propozycjeDoKompletu, szukanaDla } from "@/lib/doKompletu";

const CECHY: Record<string, string[]> = {
  dziewczynki: ["Miękka, przyjazna skórze tkanina", "Wygodny krój na co dzień", "Łatwe pranie w 30°C"],
  chlopcy: ["Wytrzymały materiał na zabawę", "Wygodny, swobodny krój", "Łatwe pranie w 30°C"],
  niemowleta: ["Delikatna bawełna dla niemowląt", "Łatwe zakładanie i zmiana pieluszki", "Bez uciskających szwów"],
  dorosli: ["Wygodny, sportowy fason", "Miękki, ciepły materiał", "Szeroki zakres rozmiarów"],
};
// Elegancka koszula to nie dres — własne cechy.
const CECHY_KOSZULI = ["Klasyczny, elegancki krój", "Mankiety zapinane na guziki", "Rozmiar według kołnierzyka (w nawiasie rozmiar literowy)"];

/**
 * Galeria + panel zakupu z przełączaniem koloru W MIEJSCU (bez przeładowania
 * strony). Klik w kolor natychmiast zmienia zdjęcia/cenę/stan/rozmiary wybranego
 * wariantu i aktualizuje adres — koniec z „miga poprzedni kolor" na wolnym łączu.
 */
export function PanelZakupu({ warianty, startId, doKompletu = [] }: { warianty: Produkt[]; startId: string; doKompletu?: Produkt[] }) {
  const [aktywnyId, setAktywnyId] = useState(startId);
  // Po dodaniu do koszyka: rozmiar dodanej sztuki → propozycje „do kompletu” (spodnie do swetra i odwrotnie).
  const [dodany, setDodany] = useState<{ rozmiar?: string } | null>(null);
  const { pozycje } = useKoszyk();
  const [wybranyRozmiar, setWybranyRozmiar] = useState<string | undefined>(undefined);
  const p = warianty.find((x) => x.id === aktywnyId) ?? warianty[0];

  // Adres w pasku zgodny z wybranym kolorem (bez przeładowania) — do udostępnienia/odświeżenia.
  useEffect(() => {
    if (typeof window !== "undefined" && aktywnyId !== startId) {
      window.history.replaceState(null, "", urlProduktu(warianty.find((x) => x.id === aktywnyId) ?? { id: aktywnyId, nazwa: "" }));
    }
  }, [aktywnyId, startId, warianty]);

  // Opis pod panelem przełącza się razem z kolorem.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(ZDARZENIE_WARIANTU, { detail: { id: aktywnyId } }));
  }, [aktywnyId]);

  // GA4: obejrzenie produktu (także po zmianie koloru — to inny wariant/oferta).
  useEffect(() => {
    pomiarProduktu("view_item", pozycjaPomiaru(p));
    licz(p.id, "w");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);

  const kolory = useMemo(() => wariantyKoloru(warianty, p), [warianty, p]);
  // Zmiana koloru = nowy wybór; propozycje pokazujemy dopiero po dodaniu tego wariantu.
  useEffect(() => setDodany(null), [aktywnyId]);
  const kompletDlaRozmiaru = useMemo(
    () => (dodany && doKompletu.length ? propozycjeDoKompletu(doKompletu, dodany.rozmiar, new Set(pozycje.map((x) => x.id))) : []),
    // Bez `pozycje` w zależnościach: dodanie propozycji nie ma jej zabierać spod palca (przycisk pokazuje „✓ W koszyku”).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dodany, doKompletu],
  );
  const zdjecia = p.zdjecia?.length ? p.zdjecia : p.zdjecie ? [p.zdjecie] : [];
  const placeholder = {
    background: `repeating-linear-gradient(115deg, oklch(90% 0.02 ${p.hue}) 0 18px, oklch(95% 0.01 ${p.hue}) 18px 36px)`,
  };
  const stara = cenaPrzedObnizka(p); // plakietka „-20%": cena w panelu jest już po obniżce
  const et = etykietaStanu(p.stan);
  const kolorStanu = et?.ton === "brak" ? "text-ink-2" : et?.ton === "malo" ? "text-akcent" : "text-[oklch(52%_0.13_150)]";

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-12">
      {/* key = remount galerii przy zmianie koloru → reset do 1. zdjęcia wybranego wariantu */}
      <Galeria key={p.id} zdjecia={zdjecia} alt={p.nazwa} placeholder={placeholder} />

      <div className="flex flex-col px-4 md:px-0">
        {/* key = przy zmianie koloru edytujemy wybrany wariant */}
        <EdycjaProduktu key={`edycja-${p.id}`} produkt={p} wariant="strona" />
        <p className="mb-1.5 text-[12px] uppercase tracking-wide text-ink-2 md:mb-2 md:text-[13px]">
          {KATEGORIE_LABEL[p.kategoria]} · {p.wiekLabel}
          {p.kolor ? <span> · {p.kolor}</span> : null}
        </p>
        <h1 className="mb-2 text-[21px] font-extrabold leading-tight tracking-tight md:mb-3 md:text-[36px]">{p.nazwa}</h1>
        {stara ? (
          <div className="mb-2">
            <p className="flex flex-wrap items-baseline gap-x-2.5 text-[26px] font-extrabold text-cena">
              {formatCena(p.cena)} zł
              <s className="text-[17px] font-semibold text-ink-2">{formatCena(stara)} zł</s>
              <span className="rounded-md bg-cena px-1.5 py-0.5 text-[12px] font-extrabold text-white">{p.badge}</span>
            </p>
            <p className="text-[12.5px] text-ink-2">Najniższa cena z 30 dni przed obniżką: {formatCena(stara)} zł.</p>
          </div>
        ) : (
          <p className="mb-2 text-[26px] font-extrabold text-ink">{formatCena(p.cena)} zł</p>
        )}
        {p.stan === 0 ? null : <PromocjaProduktu cena={p.cena} />}
        {et ? (
          <p className={`mb-3 flex items-center gap-1.5 text-[13.5px] font-semibold ${kolorStanu}`}>
            {et.ton === "malo" ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M13 2 4.5 12.8c-.4.5 0 1.2.6 1.2H11l-1 8 8.5-10.8c.4-.5 0-1.2-.6-1.2H12l1-8Z" />
              </svg>
            ) : et.ton === "ok" ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                <path d="m5 13 4 4L19 7" />
              </svg>
            ) : null}
            {et.tekst}
          </p>
        ) : (
          <div className="mb-3" />
        )}

        {p.stan !== 0 ? <TerminDostawy koszt klasa="mb-5 flex items-center gap-2 text-[13.5px] text-ink-2 md:mb-6" /> : <div className="mb-5 md:mb-6" />}

        {kolory.length > 1 ? (
          <div className="mb-5 md:mb-6">
            <p className="mb-2.5 text-[13.5px] font-semibold text-ink">
              Kolor: <span className="font-normal text-ink-2">{p.kolor ?? "—"}</span>
              <span className="ml-1 text-ink-2">({kolory.length} do wyboru)</span>
            </p>
            <div className="flex flex-wrap gap-2.5">
              {kolory.map((w) => (
                <button
                  key={w.id}
                  onClick={() => setAktywnyId(w.id)}
                  title={`${w.kolor ?? "kolor"}${w.dostepny ? "" : " — brak"}`}
                  aria-label={w.kolor ?? "kolor"}
                  className={`relative block h-14 w-14 overflow-hidden rounded-xl border-2 bg-white transition-all ${
                    w.aktywny ? "border-ink ring-2 ring-ink ring-offset-2" : "border-linia hover:border-ink"
                  }`}
                >
                  {w.zdjecie ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={zdjecie(w.zdjecie, "s128")} alt={w.kolor ?? ""} className={`h-full w-full object-contain p-0.5 ${w.dostepny ? "" : "opacity-40"}`} loading="lazy" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] text-ink-2">{w.kolor?.slice(0, 6)}</span>
                  )}
                  {!w.dostepny ? <span className="absolute inset-x-0 bottom-0 bg-white/85 text-center text-[8px] font-semibold text-ink-2">brak</span> : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* key = świeży stan wyboru rozmiaru przy zmianie koloru */}
        <DodajDoKoszyka key={`koszyk-${p.id}`} produkt={p} onZmianaRozmiaru={setWybranyRozmiar} onDodano={(r) => setDodany({ rozmiar: r })} />
        {dodany && kompletDlaRozmiaru.length ? (
          <DoKompletu propozycje={kompletDlaRozmiaru} szukana={szukanaDla(p) ?? "dol"} rozmiar={dodany.rozmiar} className="-mt-4 mb-6" />
        ) : null}
        <ZapytajDoradce nazwa={p.nazwa} />

        <ul className="mt-2 flex flex-col gap-2 border-t border-linia pt-5 md:mt-6 md:pt-6">
          {(/\bkoszul[aei]\b/i.test(p.nazwa) ? CECHY_KOSZULI : CECHY[p.kategoria] ?? []).map((c) => (
            <li key={c} className="flex items-start gap-2 text-[14px] text-ink-2">
              <span className="mt-2 h-1 w-1 shrink-0 bg-akcent" />
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
