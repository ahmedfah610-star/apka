"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

// Doradca AI — przycisk i stan okna. Samo okno (czat) ładuje się dopiero po kliknięciu,
// więc strony sklepu nie są cięższe. Test A/B: doradcę widzi część odwiedzających (procent
// z panelu); ?doradca=1 włącza go na tym urządzeniu do testów, ?doradca=0 wyłącza.

const OknoDoradcy = dynamic(() => import("@/components/asystent/OknoDoradcy").then((m) => m.OknoDoradcy), { ssr: false });

import { KLUCZ_GRUPY } from "@/lib/asystent/grupa";

type Ctx = { widoczny: boolean; otworz: (pytanie?: string) => void };
const Kontekst = createContext<Ctx>({ widoczny: false, otworz: () => {} });
export const useDoradca = () => useContext(Kontekst);

const UKRYTE = [/^\/zamowienie/, /^\/admin/, /^\/admin2/];

export function DoradcaProvider({ children }: { children: React.ReactNode }) {
  const sciezka = usePathname() ?? "/";
  const [aktywny, setAktywny] = useState(false);
  const [otwarty, setOtwarty] = useState(false);
  const [startowe, setStartowe] = useState<string | undefined>();

  useEffect(() => {
    let anuluj = false;
    const p = new URLSearchParams(window.location.search).get("doradca");
    try {
      if (p === "0") localStorage.removeItem(KLUCZ_GRUPY);
      if (p === "1") localStorage.setItem(KLUCZ_GRUPY, "wymuszona");
    } catch {
      /* brak localStorage */
    }
    fetch("/api/asystent")
      .then((r) => r.json())
      .then((c: { wlaczony?: boolean; procent?: number }) => {
        if (anuluj) return;
        let g: string | null = null;
        try {
          g = p === "0" ? "bez" : localStorage.getItem(KLUCZ_GRUPY);
          // 100% = doradca dla wszystkich, także tych wylosowanych wcześniej do grupy „bez”.
          if (p !== "0" && (c.procent ?? 0) >= 100 && g !== "wymuszona") {
            g = "z";
            localStorage.setItem(KLUCZ_GRUPY, g);
          }
          if (!g) {
            g = Math.random() * 100 < (c.procent ?? 0) ? "z" : "bez";
            localStorage.setItem(KLUCZ_GRUPY, g);
          }
        } catch {
          g = (c.procent ?? 0) >= 100 ? "z" : "bez";
        }
        setAktywny(!!c.wlaczony && (g === "z" || g === "wymuszona"));
      })
      .catch(() => {});
    return () => {
      anuluj = true;
    };
  }, []);

  const widoczny = aktywny && !UKRYTE.some((r) => r.test(sciezka));
  const otworz = useCallback((pytanie?: string) => {
    setStartowe(pytanie);
    setOtwarty(true);
  }, []);
  // Na stronie produktu na telefonie zamiast pływającego przycisku jest link pod rozmiarami.
  const stronaProduktu = /^\/produkty\/[^/]+/.test(sciezka);

  return (
    <Kontekst.Provider value={{ widoczny, otworz }}>
      {children}
      {widoczny && !otwarty ? (
        <button
          type="button"
          onClick={() => otworz()}
          aria-label="Otwórz doradcę AI"
          className={`fixed bottom-5 right-4 z-[55] items-center gap-2 rounded-full bg-ink py-3 pl-3.5 pr-4 text-[14.5px] font-bold text-white shadow-[0_12px_28px_-12px_rgba(0,0,0,0.55)] hover:bg-akcent md:right-6 md:flex ${
            stronaProduktu ? "hidden" : "flex"
          }`}
        >
          <span className="rounded-full bg-[#0f7a55] px-1.5 py-0.5 text-[10.5px] tracking-wide">AI</span>
          <span className="md:hidden">Doradca</span>
          <span className="hidden md:inline">Doradca — pomóc w wyborze?</span>
        </button>
      ) : null}
      {widoczny && otwarty ? <OknoDoradcy startowe={startowe} onZamknij={() => setOtwarty(false)} /> : null}
    </Kontekst.Provider>
  );
}

/** Karta produktu: „Masz pytanie o ten produkt?” — otwiera doradcę AI z nazwą produktu w polu. */
export function ZapytajDoradce({ nazwa }: { nazwa: string }) {
  const { widoczny, otworz } = useDoradca();
  if (!widoczny) return null;
  return (
    <button
      type="button"
      onClick={() => otworz(`Pytam o: ${nazwa}. `)}
      className="mt-3 flex w-full items-center gap-3 rounded-xl border border-linia bg-white px-3.5 py-3 text-left transition-colors hover:border-ink-2"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e6f3ec] text-[11px] font-extrabold text-[#0f7a55]" aria-hidden>
        AI
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-bold text-ink">Masz pytanie o ten produkt?</span>
        <span className="block text-[12.5px] leading-snug text-ink-2">Rozmiar, wymiary, dostawa — doradca AI odpowie od razu</span>
      </span>
      <span className="shrink-0 text-[13.5px] font-bold text-[#0f7a55]">Zapytaj ›</span>
    </button>
  );
}

/** Strona główna, „Nie wiesz, jaki rozmiar wybrać?” — doradca AI albo kontakt ze sklepem. */
export function PrzyciskiPomocy() {
  const { widoczny, otworz } = useDoradca();
  return (
    <div className="flex flex-wrap gap-2.5">
      {widoczny ? (
        <button
          type="button"
          onClick={() => otworz()}
          className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-[14px] font-bold text-white hover:bg-akcent"
        >
          <span className="rounded-full bg-[#0f7a55] px-1.5 py-0.5 text-[10.5px] tracking-wide">AI</span>
          Spytaj doradcę AI
        </button>
      ) : null}
      <a
        href="/kontakt"
        className={`rounded-lg px-4 py-2.5 text-[14px] font-bold no-underline ${widoczny ? "border border-linia-2 text-ink hover:border-ink" : "bg-ink text-white hover:bg-akcent"}`}
      >
        Skontaktuj się z nami
      </a>
    </div>
  );
}
