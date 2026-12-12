"use client";

import { useState } from "react";

export type Link = { id: string; nazwa: string; kolor: string | null; rozmiary: string[]; stan: number; url: string; ukryty?: boolean };

/** Lista linków do produktów (po rozdzieleniu / scaleniu) + „Kopiuj linki”. */
export function LinkiProduktow({ linki, dopisek }: { linki: Link[]; dopisek?: (l: Link) => string | null }) {
  const [skopiowano, setSkopiowano] = useState(false);
  if (!linki.length) return null;
  return (
    <div className="text-[13px]">
      <ul className="space-y-1.5">
        {linki.map((l) => (
          <li key={l.id}>
            <a href={l.url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
              {l.nazwa}
              {l.kolor ? ` — ${l.kolor}` : ""} ↗
            </a>
            <span className="text-ink-2">
              {" "}
              · rozm. {l.rozmiary.join(", ") || "—"} · stan {l.stan}
              {l.ukryty ? " · ukryty" : ""}
              {dopisek?.(l) ? ` · ${dopisek(l)}` : ""}
            </span>
            <br />
            <span className="break-all text-[11.5px] text-ink-2">{l.url}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard
            ?.writeText(linki.map((l) => `${l.nazwa}${l.kolor ? ` — ${l.kolor}` : ""}: ${l.url}`).join("\n"))
            .then(() => setSkopiowano(true))
            .catch(() => undefined);
        }}
        className="mt-2 rounded-md border border-linia-2 px-2.5 py-1 text-[12px] font-semibold"
      >
        {skopiowano ? "✓ Skopiowano" : "Kopiuj linki"}
      </button>
    </div>
  );
}
