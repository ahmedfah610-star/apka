"use client";

import Link from "next/link";
import { useState } from "react";
import { useKoszyk } from "@/components/KoszykContext";
import { pozycjaPomiaru } from "@/components/DodajDoKoszyka";
import type { PropozycjaKompletu, Szukana } from "@/lib/doKompletu";
import { formatCena } from "@/lib/filtrowanie";
import { zdjecie } from "@/lib/zdjecia";
import { urlProduktu } from "@/lib/adresProduktu";
import { pomiarProduktu } from "@/lib/analityka";

/** „Do kompletu” — męskie spodnie do swetra/bluzy (i odwrotnie), w pasującym rozmiarze, dodawane jednym kliknięciem. */
export function DoKompletu({
  propozycje,
  szukana,
  rozmiar,
  className = "",
}: {
  propozycje: PropozycjaKompletu[];
  szukana: Szukana;
  rozmiar?: string;
  className?: string;
}) {
  const { dodaj } = useKoszyk();
  const [dodane, setDodane] = useState<Set<string>>(new Set());
  if (!propozycje.length) return null;

  return (
    <section className={`rounded-2xl border border-linia bg-white p-4 sm:p-5 ${className}`}>
      <h2 className="text-[15px] font-bold">{szukana === "dol" ? "Dobierz spodnie do kompletu" : szukana === "sweter" ? "Dobierz sweter do koszuli" : "Dobierz górę do kompletu"}</h2>
      {rozmiar ? <p className="mb-3 mt-0.5 text-[13px] text-ink-2">W rozmiarze pasującym do {rozmiar}.</p> : <div className="mb-3" />}
      <div className="grid grid-cols-3 gap-3">
        {propozycje.map(({ produkt: p, rozmiar: r }) => {
          const juz = dodane.has(p.id);
          return (
            <div key={p.id} className="flex min-w-0 flex-col">
              <Link href={urlProduktu(p)} className="mb-2 block aspect-square overflow-hidden rounded-lg bg-szary/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={zdjecie(p.zdjecie, "s360")} alt={p.nazwa} loading="lazy" className="h-full w-full object-contain" />
              </Link>
              <Link href={urlProduktu(p)} className="line-clamp-2 text-[12px] leading-snug text-ink no-underline hover:text-akcent">
                {p.nazwa}
              </Link>
              <p className="mt-1 text-[13px] font-bold">
                {formatCena(p.cena)} zł{r ? <span className="font-normal text-ink-2"> · {r}</span> : null}
              </p>
              <button
                type="button"
                disabled={juz}
                onClick={() => {
                  dodaj(p.id, r, 1);
                  pomiarProduktu("add_to_cart", { ...pozycjaPomiaru(p), rozmiar: r });
                  setDodane((s) => new Set(s).add(p.id));
                }}
                className={`mt-auto rounded-lg border-2 px-2 py-2 text-[12.5px] font-bold transition-colors ${
                  juz ? "border-linia bg-szary text-ink-2" : "border-ink bg-white text-ink hover:bg-szary"
                }`}
              >
                {juz ? "✓ W koszyku" : "+ Dodaj"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
