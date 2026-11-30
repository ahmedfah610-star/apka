"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Produkt } from "@/data/produkty";
import { useKoszyk } from "@/components/KoszykContext";
import { pozycjaPomiaru } from "@/components/DodajDoKoszyka";
import { propozycjeDoDarmowej } from "@/lib/dobierz";
import { formatCena } from "@/lib/filtrowanie";
import { zdjecie } from "@/lib/zdjecia";
import { urlProduktu } from "@/lib/adresProduktu";
import { pomiarProduktu } from "@/lib/analityka";

/** Koszyk: „Dobierz do darmowej dostawy” — produkty w rozmiarze z koszyka, dodawane jednym kliknięciem. */
export function DobierzDoDarmowej({
  katalog,
  koszyk,
  brakuje,
}: {
  katalog: Produkt[];
  koszyk: { poz: { id: string; rozmiar?: string }; produkt: Produkt }[];
  brakuje: number;
}) {
  const { dodaj } = useKoszyk();
  const propozycje = useMemo(() => propozycjeDoDarmowej(katalog, koszyk, brakuje), [katalog, koszyk, brakuje]);
  if (!propozycje.length) return null;

  return (
    <section className="mt-5 rounded-2xl border border-linia bg-white p-4 sm:p-5">
      <h2 className="text-[15px] font-bold">Dobierz do darmowej dostawy</h2>
      <p className="mb-4 mt-0.5 text-[13px] text-ink-2">
        Brakuje {formatCena(brakuje)} zł{koszyk.some((k) => k.poz.rozmiar) ? " — w rozmiarach, które już wybrałeś" : ""}.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {propozycje.map(({ produkt: p, rozmiar }) => (
          <div key={p.id} className="flex flex-col">
            <Link href={urlProduktu(p)} className="mb-2 block aspect-square overflow-hidden rounded-lg bg-szary/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={zdjecie(p.zdjecie, "s512")} alt={p.nazwa} loading="lazy" className="h-full w-full object-contain" />
            </Link>
            <Link href={urlProduktu(p)} className="line-clamp-2 text-[12.5px] leading-snug text-ink no-underline hover:text-akcent">
              {p.nazwa}
            </Link>
            <p className="mt-1 text-[13.5px] font-bold">
              {formatCena(p.cena)} zł{rozmiar ? <span className="font-normal text-ink-2"> · rozm. {rozmiar}</span> : null}
            </p>
            <button
              type="button"
              onClick={() => {
                dodaj(p.id, rozmiar, 1);
                pomiarProduktu("add_to_cart", { ...pozycjaPomiaru(p), rozmiar });
              }}
              className="mt-2 rounded-lg border-2 border-ink bg-white px-3 py-2 text-[13px] font-bold text-ink transition-colors hover:bg-szary"
            >
              + Dodaj
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
