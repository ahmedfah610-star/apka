"use client";

import { useEffect, useMemo, useState } from "react";
import { KartaProduktu } from "@/components/KartaProduktu";
import { PRODUKTY, type Produkt } from "@/data/produkty";
import { pobierzKatalog } from "@/lib/katalogKlient";

const KLUCZ = "fasolka-ostatnio";
const LIMIT = 12;

export function OstatnioOgladane({ aktualnyId }: { aktualnyId: string }) {
  const [ids, setIds] = useState<string[]>([]);
  const [katalog, setKatalog] = useState<Produkt[]>(PRODUKTY);

  // Zapis bieżącego produktu na górę listy i odczyt reszty.
  useEffect(() => {
    let poprzednie: string[] = [];
    try {
      poprzednie = JSON.parse(localStorage.getItem(KLUCZ) || "[]");
    } catch {
      /* ignoruj */
    }
    setIds(poprzednie.filter((id) => id !== aktualnyId));
    const nowe = [aktualnyId, ...poprzednie.filter((id) => id !== aktualnyId)].slice(0, LIMIT);
    try {
      localStorage.setItem(KLUCZ, JSON.stringify(nowe));
    } catch {
      /* ignoruj */
    }
  }, [aktualnyId]);

  useEffect(() => {
    pobierzKatalog().then((k) => {
      if (k) {
        setKatalog(k.filter((p) => p.stan !== 0)); // bez całkiem wyprzedanych
      }
    });
  }, []);

  const produkty = useMemo(() => {
    const mapa = new Map(katalog.map((p) => [p.id, p]));
    return ids.map((id) => mapa.get(id)).filter((p): p is Produkt => !!p).slice(0, 4);
  }, [ids, katalog]);

  if (produkty.length === 0) return null;

  return (
    <section className="px-4 pb-12 md:px-12 md:pb-20">
      <div className="mx-auto max-w-content">
        <h2 className="mb-4 text-[20px] font-extrabold md:mb-8 md:text-[22px] tracking-tight">Ostatnio oglądane</h2>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-5 md:grid-cols-4 md:gap-x-6 md:gap-y-8">
          {produkty.map((p) => (
            <KartaProduktu key={p.id} produkt={p} />
          ))}
        </div>
      </div>
    </section>
  );
}
