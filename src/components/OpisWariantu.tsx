"use client";

import { useEffect, useState } from "react";
import { OpisRozmiarowy } from "@/components/OpisRozmiarowy";

// Zdarzenie wysyłane przez PanelZakupu przy zmianie koloru — opis pod spodem przełącza się
// na opis wybranego koloru (każdy kolor to osobny produkt z własnym opisem z Allegro).
export const ZDARZENIE_WARIANTU = "bobas:wariant";

export type OpisGotowy =
  | { rodzaj: "rozmiary"; opisy: Record<string, string>; rozmiary: string[]; domyslny: string | null }
  | { rodzaj: "html"; html: string }
  | { rodzaj: "tekst"; tekst: string };

export function OpisWariantu({ opisy, startId, klasa }: { opisy: Record<string, OpisGotowy>; startId: string; klasa: string }) {
  const [id, setId] = useState(startId);
  useEffect(() => {
    const nasluch = (e: Event) => {
      const nowy = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (nowy) setId(nowy);
    };
    window.addEventListener(ZDARZENIE_WARIANTU, nasluch);
    return () => window.removeEventListener(ZDARZENIE_WARIANTU, nasluch);
  }, [opisy]);
  const o = opisy[id];
  // Opisu tego koloru nie ma na stronie (np. baza chwilowo niedostępna) — pokażemy go po przeładowaniu
  // (adres w pasku jest już adresem wybranego koloru).
  if (!o)
    return (
      <button type="button" onClick={() => location.reload()} className="text-[15px] font-semibold text-ink underline">
        Pokaż opis wybranego koloru
      </button>
    );
  if (o.rodzaj === "rozmiary") return <OpisRozmiarowy key={`opis-${id}`} opisy={o.opisy} rozmiary={o.rozmiary} domyslny={o.domyslny} klasa={klasa} />;
  if (o.rodzaj === "html") return <div key={`opis-${id}`} className={klasa} dangerouslySetInnerHTML={{ __html: o.html }} />;
  return <p className="text-[15px] leading-relaxed text-ink-2">{o.tekst}</p>;
}
