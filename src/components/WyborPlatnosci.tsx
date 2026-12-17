"use client";

import { useEffect, useState } from "react";
import { domyslnaPlatnosc, metodyDlaUrzadzenia, wykryjPortfele, type IdPlatnosci, type MetodaPlatnosci } from "@/lib/metodyPlatnosci";

/** Lista metod płatności (Apple Pay / Google Pay tylko na urządzeniach, które je obsługują). */
export function WyborPlatnosci({ wybrana, onWybor, kompakt = false }: { wybrana: IdPlatnosci | null; onWybor: (id: IdPlatnosci) => void; kompakt?: boolean }) {
  const [metody, setMetody] = useState<MetodaPlatnosci[] | null>(null);
  useEffect(() => {
    const { portfele, android } = wykryjPortfele();
    const lista = metodyDlaUrzadzenia(portfele);
    setMetody(lista);
    if (!wybrana || !lista.some((m) => m.id === wybrana)) onWybor(domyslnaPlatnosc(portfele, android));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!metody) return <div className={kompakt ? "h-[200px]" : "h-[300px]"} aria-hidden />;
  return (
    <div role="radiogroup" aria-label="Sposób płatności" className="flex flex-col gap-2">
      {metody.map((m) => {
        const on = m.id === wybrana;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onWybor(m.id)}
            className={`flex w-full items-center gap-3 rounded-xl border bg-white text-left transition-colors ${kompakt ? "px-3 py-2.5" : "px-3.5 py-3"} ${
              on ? "border-2 border-ink bg-szary/30" : "border-linia-2 hover:border-ink"
            }`}
          >
            <span className={`h-5 w-5 shrink-0 rounded-full border-2 ${on ? "border-[6px] border-ink" : "border-linia-2"}`} aria-hidden />
            <Ikona id={m.id} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[14.5px] font-semibold text-ink">
                {m.nazwa}
                {m.znak ? <span className="rounded-full bg-akcent-2 px-2 py-0.5 text-[11px] font-bold text-akcent">{m.znak}</span> : null}
              </span>
              {!kompakt || on ? <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{m.opis}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Ikona({ id }: { id: IdPlatnosci }) {
  const baza = "flex h-7 w-10 shrink-0 items-center justify-center rounded-md border text-[11px] font-extrabold";
  if (id === "apple") return <span className={`${baza} border-black bg-black text-white`}>Pay</span>;
  if (id === "google")
    return (
      <span className={`${baza} border-linia bg-white text-ink`}>
        <span className="text-[#4285F4]">G</span>&nbsp;Pay
      </span>
    );
  if (id === "blik") return <span className={`${baza} border-black bg-black tracking-wide text-white`}>BLIK</span>;
  return (
    <span className={`${baza} border-linia bg-white text-ink`} aria-hidden>
      {id === "karta" ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M2 10h20" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18M12 3l9 5H3z" />
        </svg>
      )}
    </span>
  );
}
