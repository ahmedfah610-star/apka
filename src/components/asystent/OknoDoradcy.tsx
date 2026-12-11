"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import type { Produkt } from "@/data/produkty";
import type { KartaCzatu } from "@/lib/asystent/narzedzia";
import { useKoszyk } from "@/components/KoszykContext";
import { pobierzKatalog } from "@/lib/katalogKlient";
import { pomiarProduktu } from "@/lib/analityka";
import { formatCena } from "@/lib/filtrowanie";
import { KLUCZ_GRUPY, KLUCZ_ROZMOWY, KLUCZ_UZYCIA } from "@/lib/asystent/grupa";

const KupTeraz = dynamic(() => import("@/components/KupTeraz").then((m) => m.KupTeraz), { ssr: false });

type Wiad = { rola: "klient" | "doradca"; tekst: string; karty?: KartaCzatu[]; blad?: boolean; ocena?: 1 | -1 };
type Rozmowa = { id: string; wiadomosci: Wiad[] };

const KLUCZ = KLUCZ_ROZMOWY;
const PYTANIA = ["Prezent dla niemowlaka", "Jaki rozmiar wybrać?", "Zdążę przed Wigilią?", "Ile kosztuje dostawa?"];
const POWITANIE: Wiad = {
  rola: "doradca",
  tekst: "Cześć! Jestem asystentem AI sklepu. Napisz, dla kogo szukasz i ile lat ma dziecko (albo ile ma cm) — dobiorę rozmiar i pokażę, co mamy na stanie.",
};

const nowaRozmowa = (): Rozmowa => ({ id: crypto.randomUUID(), wiadomosci: [] });
function wczytaj(): Rozmowa {
  try {
    const r = JSON.parse(sessionStorage.getItem(KLUCZ) || "null") as Rozmowa | null;
    if (r?.id && Array.isArray(r.wiadomosci)) return r;
  } catch {
    /* brak */
  }
  return nowaRozmowa();
}

/** Tekst odpowiedzi: bez HTML, bez linków spoza sklepu, **pogrubienie** i nowe linie. */
function Tresc({ tekst }: { tekst: string }) {
  const czysty = tekst.replace(/https?:\/\/(?!(www\.)?bobas-shopping\.pl)\S+/gi, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  return (
    <>
      {czysty.split("\n").map((linia, i, wszystkie) => (
        <Fragment key={i}>
          {linia.split(/(\*\*[^*]+\*\*)/g).map((cz, j) =>
            /^\*\*[^*]+\*\*$/.test(cz) ? <strong key={j}>{cz.slice(2, -2)}</strong> : <Fragment key={j}>{cz.replace(/^\s*[-*]\s+/, "• ")}</Fragment>,
          )}
          {i < wszystkie.length - 1 ? <br /> : null}
        </Fragment>
      ))}
    </>
  );
}

function Karta({ k, onKupTeraz }: { k: KartaCzatu; onKupTeraz: (k: KartaCzatu, rozmiar: string | null) => void }) {
  const { dodaj } = useKoszyk();
  const [rozmiar, setRozmiar] = useState<string | null>(k.rozmiar);
  const [info, setInfo] = useState("");
  const trzebaRozmiaru = k.rozmiary.length > 0 && !rozmiar;
  const dodajDoKoszyka = () => {
    if (trzebaRozmiaru) return setInfo("Wybierz rozmiar");
    dodaj(k.id, rozmiar ?? undefined, 1);
    pomiarProduktu("add_to_cart", { id: k.id, nazwa: k.nazwa, cena: k.cena, ilosc: 1, kolor: k.kolor, rozmiar: rozmiar ?? undefined });
    setInfo("✓ W koszyku");
  };
  return (
    <div className="flex max-w-[94%] gap-2.5 rounded-xl border border-linia bg-white p-2">
      <Link href={k.url} className="block h-[74px] w-[74px] shrink-0 overflow-hidden rounded-lg bg-szary/50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={k.zdjecie} alt={k.nazwa} className="h-full w-full object-contain" loading="lazy" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={k.url} className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink no-underline hover:text-akcent">
          {k.nazwa}
        </Link>
        <p className="mt-0.5 text-[12.5px]">
          <strong>{formatCena(k.cena)} zł</strong>
          {k.cenaZKodem && k.kod ? <span className="ml-1 text-[11.5px] font-semibold text-[#0f7a55]">{formatCena(k.cenaZKodem)} zł z kodem</span> : null}
        </p>
        {k.rozmiary.length > 1 || (k.rozmiary.length === 1 && !k.rozmiar) ? (
          <div className="mt-1 flex flex-wrap gap-1">
            {k.rozmiary.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRozmiar(r);
                  setInfo("");
                }}
                className={`rounded-md border px-1.5 py-0.5 text-[11.5px] font-bold ${rozmiar === r ? "border-ink bg-ink text-white" : "border-linia-2 bg-white text-ink"}`}
              >
                {r}
              </button>
            ))}
          </div>
        ) : k.rozmiar ? (
          <p className="text-[11.5px] text-ink-2">rozm. {k.rozmiar} · na stanie</p>
        ) : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => (trzebaRozmiaru ? setInfo("Wybierz rozmiar") : onKupTeraz(k, rozmiar))}
            className="rounded-lg bg-ink px-2.5 py-1.5 text-[11.5px] font-bold text-white hover:bg-akcent"
          >
            Kup teraz
          </button>
          <button type="button" onClick={dodajDoKoszyka} className="rounded-lg border-[1.5px] border-ink bg-white px-2.5 py-1 text-[11.5px] font-bold text-ink">
            Do koszyka
          </button>
          {info ? <span className={`text-[11.5px] font-semibold ${info.startsWith("✓") ? "text-[#0f7a55]" : "text-cena"}`}>{info}</span> : null}
        </div>
      </div>
    </div>
  );
}

/** „Zapytaj sprzedawcę” w oknie czatu — wiadomość mailem do sklepu (to samo co formularz na stronie Kontakt). */
function ZapytajSprzedawce({ strona, onWroc, onWyslane }: { strona: string; onWroc: () => void; onWyslane: () => void }) {
  const [imie, setImie] = useState("");
  const [email, setEmail] = useState("");
  const [tresc, setTresc] = useState("");
  const [hp, setHp] = useState("");
  const [stan, setStan] = useState<"" | "wysylam" | "wyslane">("");
  const [blad, setBlad] = useState("");
  const pole = "block w-full rounded-xl border border-linia-2 bg-white px-3 py-2.5 text-[16px] outline-none focus:border-ink md:text-[14px]";
  async function wyslij(e: React.FormEvent) {
    e.preventDefault();
    setStan("wysylam");
    setBlad("");
    try {
      const r = await fetch("/api/kontakt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imie, email, wiadomosc: `${tresc}\n\n— wysłane z czatu doradcy AI, strona: bobas-shopping.pl${strona}`, hp }),
      });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string };
      if (!r.ok || d.ok === false) {
        setStan("");
        return setBlad(d.blad || "Nie udało się wysłać — spróbuj ponownie.");
      }
      setStan("wyslane");
      onWyslane();
    } catch {
      setStan("");
      setBlad("Brak połączenia — spróbuj ponownie.");
    }
  }
  if (stan === "wyslane")
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e6f3ec] text-[26px] text-[#0f7a55]">✓</div>
        <p className="text-[15px] font-bold">Wiadomość wysłana!</p>
        <p className="text-[13.5px] text-ink-2">Sprzedawca odpowie na podany e-mail — zwykle tego samego dnia roboczego.</p>
        <button type="button" onClick={onWroc} className="mt-2 rounded-xl border-[1.5px] border-ink px-4 py-2 text-[13.5px] font-bold">
          Wróć do doradcy
        </button>
      </div>
    );
  return (
    <form onSubmit={wyslij} className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-[#fafafa] px-3.5 py-3">
      <button type="button" onClick={onWroc} className="text-[13px] font-semibold text-ink-2 hover:text-ink">
        ‹ Wróć do doradcy
      </button>
      <p className="text-[15px] font-extrabold">Zapytaj sprzedawcę</p>
      <p className="text-[12.5px] text-ink-2">Odpisze sprzedawca z bobas-shopping — mailem, zwykle tego samego dnia roboczego.</p>
      <input className={pole} value={imie} onChange={(e) => setImie(e.target.value)} placeholder="Imię" autoComplete="given-name" required maxLength={60} />
      <input className={pole} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" type="email" autoComplete="email" inputMode="email" required />
      <textarea className={`${pole} min-h-[110px] resize-none`} value={tresc} onChange={(e) => setTresc(e.target.value.slice(0, 3000))} placeholder="Twoje pytanie do sprzedawcy" required minLength={5} />
      <input value={hp} onChange={(e) => setHp(e.target.value)} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden />
      {blad ? <p className="text-[13px] font-semibold text-cena">{blad}</p> : null}
      <button type="submit" disabled={stan === "wysylam"} className="w-full rounded-xl bg-ink py-3 text-[14.5px] font-bold text-white disabled:opacity-50">
        {stan === "wysylam" ? "Wysyłam…" : "Wyślij wiadomość"}
      </button>
    </form>
  );
}

/** Na telefonie: rozmiar okna dopasowany do widocznej części ekranu (iPhone przy otwartej klawiaturze). */
function useWidok(): { top: number; wys: number; klawiatura: boolean } | null {
  const [w, setW] = useState<{ top: number; wys: number; klawiatura: boolean } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    const tel = window.matchMedia("(max-width: 767px)");
    if (!v) return;
    const licz = () => {
      if (!tel.matches) return setW(null);
      const klawiatura = v.height < window.innerHeight * 0.8;
      const wys = klawiatura ? v.height : Math.round(v.height * 0.88);
      setW({ top: v.offsetTop + v.height - wys, wys, klawiatura });
    };
    licz();
    v.addEventListener("resize", licz);
    v.addEventListener("scroll", licz);
    tel.addEventListener("change", licz);
    // Strona pod spodem się nie przewija, gdy okno jest otwarte.
    const html = document.documentElement;
    const bylo = html.style.overflow;
    if (tel.matches) html.style.overflow = "hidden";
    return () => {
      v.removeEventListener("resize", licz);
      v.removeEventListener("scroll", licz);
      tel.removeEventListener("change", licz);
      html.style.overflow = bylo;
    };
  }, []);
  return w;
}

export function OknoDoradcy({ startowe, onZamknij }: { startowe?: string; onZamknij: () => void }) {
  const sciezka = usePathname() ?? "/";
  const [rozmowa, setRozmowa] = useState<Rozmowa>(() => (typeof window === "undefined" ? nowaRozmowa() : wczytaj()));
  const [pole, setPole] = useState(startowe ?? "");
  const [pisze, setPisze] = useState(false);
  const [szuka, setSzuka] = useState(false);
  const [kupTeraz, setKupTeraz] = useState<{ produkt: Produkt; rozmiar?: string } | null>(null);
  const [kontakt, setKontakt] = useState(false);
  const widok = useWidok();
  const lista = useRef<HTMLDivElement>(null);
  const wejscie = useRef<HTMLTextAreaElement>(null);
  const przerwij = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(KLUCZ, JSON.stringify(rozmowa));
    } catch {
      /* brak */
    }
    // Przewijamy tylko listę wiadomości (scrollIntoView przesuwał na iPhonie całą stronę).
    const l = lista.current;
    if (l) l.scrollTop = l.scrollHeight;
  }, [rozmowa, kontakt]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !kupTeraz && onZamknij();
    window.addEventListener("keydown", esc);
    // Na telefonie nie otwieramy klawiatury od razu — najpierw widać powitanie i podpowiedzi.
    if (!window.matchMedia("(max-width: 767px)").matches) wejscie.current?.focus();
    return () => window.removeEventListener("keydown", esc);
  }, [onZamknij, kupTeraz]);
  useEffect(() => () => przerwij.current?.abort(), []);

  async function wyslij(tekst: string) {
    const t = tekst.trim().slice(0, 500);
    if (!t || pisze) return;
    try {
      localStorage.setItem(KLUCZ_UZYCIA, "1");
    } catch {
      /* brak */
    }
    const id = rozmowa.id;
    const historia: Wiad[] = [...rozmowa.wiadomosci, { rola: "klient", tekst: t }];
    setRozmowa({ id, wiadomosci: [...historia, { rola: "doradca", tekst: "" }] });
    setPole("");
    if (wejscie.current) wejscie.current.style.height = "";
    // Na telefonie chowamy klawiaturę, żeby było widać odpowiedź i karty produktów.
    if (window.matchMedia("(max-width: 767px)").matches) wejscie.current?.blur();
    setPisze(true);
    const zmienOstatnia = (f: (w: Wiad) => Wiad) =>
      setRozmowa((r) => (r.id !== id ? r : { id, wiadomosci: [...r.wiadomosci.slice(0, -1), f(r.wiadomosci[r.wiadomosci.length - 1])] }));
    const ac = new AbortController();
    przerwij.current = ac;
    try {
      const res = await fetch("/api/asystent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          historia: historia.map((w) => ({ rola: w.rola, tekst: w.tekst, ...(w.karty?.length ? { karty: w.karty.map((k) => (k.rozmiar ? `${k.id}|${k.rozmiar}` : k.id)) } : {}) })),
          urzadzenie: window.matchMedia("(max-width: 767px)").matches ? "telefon" : "komputer",
          strona: sciezka,
          grupa: (() => {
            try {
              return localStorage.getItem(KLUCZ_GRUPY);
            } catch {
              return null;
            }
          })(),
        }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const d = (await res.json().catch(() => ({}))) as { blad?: string };
        zmienOstatnia((w) => ({ ...w, tekst: d.blad || "Nie udało się połączyć z doradcą. Spróbuj za chwilę.", blad: true }));
        return;
      }
      const czytnik = res.body.getReader();
      const dek = new TextDecoder();
      let bufor = "";
      for (;;) {
        const { value, done } = await czytnik.read();
        if (done) break;
        bufor += dek.decode(value, { stream: true });
        let nl;
        while ((nl = bufor.indexOf("\n")) >= 0) {
          const linia = bufor.slice(0, nl).trim();
          bufor = bufor.slice(nl + 1);
          if (!linia) continue;
          let z: { t: string; d?: string; karty?: KartaCzatu[] };
          try {
            z = JSON.parse(linia);
          } catch {
            continue;
          }
          if (z.t === "tekst" && z.d) {
            setSzuka(false);
            zmienOstatnia((w) => ({ ...w, tekst: w.tekst + z.d }));
          } else if (z.t === "szukam") setSzuka(true);
          else if (z.t === "produkty" && z.karty?.length) zmienOstatnia((w) => ({ ...w, karty: [...(w.karty ?? []), ...z.karty!] }));
          else if (z.t === "blad") zmienOstatnia((w) => ({ ...w, tekst: (w.tekst ? w.tekst + "\n\n" : "") + (z.d ?? ""), blad: true }));
        }
      }
    } catch {
      if (!ac.signal.aborted) zmienOstatnia((w) => ({ ...w, tekst: w.tekst || "Brak połączenia — spróbuj jeszcze raz.", blad: !w.tekst }));
    } finally {
      setPisze(false);
      setSzuka(false);
      if (!window.matchMedia("(max-width: 767px)").matches) wejscie.current?.focus();
    }
  }

  function ocen(i: number, ocena: 1 | -1) {
    setRozmowa((r) => ({ ...r, wiadomosci: r.wiadomosci.map((w, j) => (j === i ? { ...w, ocena } : w)) }));
    fetch("/api/asystent/ocena", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: rozmowa.id, ocena }) }).catch(() => {});
  }

  async function otworzKupTeraz(k: KartaCzatu, rozmiar: string | null) {
    const katalog = await pobierzKatalog();
    const p = katalog?.find((x) => x.id === k.id);
    if (p) setKupTeraz({ produkt: p, rozmiar: rozmiar ?? undefined });
    else window.location.href = k.url;
  }

  const wiadomosci = rozmowa.wiadomosci;
  const ostatniaDoradcy = wiadomosci.map((w) => w.rola).lastIndexOf("doradca");

  return (
    <>
      <div className="fixed inset-0 z-[64] bg-black/35 md:hidden" onClick={onZamknij} aria-hidden />
      <section
        role="dialog"
        aria-label="Doradca AI bobas-shopping"
        style={widok ? { top: widok.top, height: widok.wys, bottom: "auto" } : undefined}
        className="fixed inset-x-0 bottom-0 z-[70] flex h-[88dvh] flex-col rounded-t-2xl bg-white shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.5)] md:inset-x-auto md:bottom-5 md:right-5 md:h-[640px] md:max-h-[calc(100dvh-40px)] md:w-[400px] md:rounded-2xl md:border md:border-linia"
      >
        <header className="flex items-center gap-2.5 border-b border-linia px-3.5 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e6f3ec] text-[12px] font-extrabold text-[#0f7a55]">AI</span>
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-extrabold leading-tight">
              Doradca bobas-shopping <span className="ml-1 rounded bg-[#0f7a55] px-1.5 py-0.5 align-[2px] text-[10px] text-white">AI</span>
            </p>
            <p className="text-[11.5px] text-ink-2">Pomaga dobrać produkt i rozmiar</p>
          </div>
          {wiadomosci.length ? (
            <button
              type="button"
              title="Nowa rozmowa"
              aria-label="Nowa rozmowa"
              onClick={() => {
                przerwij.current?.abort();
                setRozmowa(nowaRozmowa());
              }}
              className="rounded-lg px-2 py-1 text-[16px] text-ink-2 hover:text-ink"
            >
              ↺
            </button>
          ) : null}
          <button type="button" aria-label="Zamknij doradcę" onClick={onZamknij} className="rounded-lg px-2 py-1 text-[18px] text-ink-2 hover:text-ink">
            ✕
          </button>
        </header>
        <p className="border-b border-[#e4efe9] bg-[#f4f8f6] px-3.5 py-1.5 text-[11.5px] leading-snug text-[#355]">
          🤖 Rozmawiasz z <strong>asystentem AI</strong> — może się pomylić, cenę i rozmiar sprawdź na karcie produktu.
        </p>

        {kontakt ? (
          <ZapytajSprzedawce
            strona={sciezka}
            onWroc={() => setKontakt(false)}
            onWyslane={() => {
              fetch("/api/asystent/ocena", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: rozmowa.id, czlowiek: true }) }).catch(() => {});
            }}
          />
        ) : (
          <>
        <div ref={lista} className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-[#fafafa] px-3 py-3">
          <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-linia bg-white px-3 py-2 text-[13.5px] leading-relaxed">{POWITANIE.tekst}</div>
          {!wiadomosci.length ? (
            <div className="flex flex-wrap gap-1.5">
              {PYTANIA.map((q) => (
                <button key={q} type="button" onClick={() => wyslij(q)} className="rounded-full border border-linia-2 bg-white px-3 py-1.5 text-[12.5px] hover:border-ink">
                  {q}
                </button>
              ))}
            </div>
          ) : null}
          {wiadomosci.map((w, i) =>
            w.rola === "klient" ? (
              <div key={i} className="ml-auto max-w-[86%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-ink px-3 py-2 text-[13.5px] leading-relaxed text-white">
                {w.tekst}
              </div>
            ) : (
              <div key={i} className="space-y-2">
                {w.tekst || !w.karty?.length ? (
                  <div
                    className={`max-w-[88%] break-words rounded-2xl rounded-bl-md border px-3 py-2 text-[13.5px] leading-relaxed ${
                      w.blad ? "border-[oklch(85%_0.08_25)] bg-[oklch(97%_0.02_25)] text-ink" : "border-linia bg-white"
                    }`}
                  >
                    {w.tekst ? <Tresc tekst={w.tekst} /> : <span className="text-ink-2">{szuka ? "Szukam w sklepie…" : "Piszę…"}</span>}
                  </div>
                ) : null}
                {w.karty?.map((k) => <Karta key={k.id} k={k} onKupTeraz={otworzKupTeraz} />)}
                {/sprzedawc/i.test(w.tekst) && !(pisze && i === wiadomosci.length - 1) ? (
                  <button
                    type="button"
                    onClick={() => setKontakt(true)}
                    className="flex items-center gap-2 rounded-xl border-[1.5px] border-ink bg-white px-3.5 py-2 text-[13px] font-bold text-ink hover:bg-szary"
                  >
                    ✉️ Zapytaj sprzedawcę
                  </button>
                ) : null}
                {i === ostatniaDoradcy && !pisze && w.tekst && !w.blad ? (
                  <div className="flex items-center gap-1.5 pl-1 text-[11.5px] text-ink-2">
                    {w.ocena ? (
                      <span>{w.ocena === 1 ? "Dzięki za ocenę 👍" : "Dzięki — sprawdzimy tę odpowiedź."}</span>
                    ) : (
                      <>
                        <span>Pomogło?</span>
                        <button type="button" aria-label="Dobra odpowiedź" onClick={() => ocen(i, 1)} className="rounded-md px-1.5 py-0.5 hover:bg-white">
                          👍
                        </button>
                        <button type="button" aria-label="Zła odpowiedź" onClick={() => ocen(i, -1)} className="rounded-md px-1.5 py-0.5 hover:bg-white">
                          👎
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            ),
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            wyslij(pole);
          }}
          className="flex items-end gap-2 border-t border-linia px-3 pb-1.5 pt-2.5"
        >
          <textarea
            ref={wejscie}
            value={pole}
            onChange={(e) => {
              setPole(e.target.value.slice(0, 500));
              // Pole rośnie razem z tekstem (do 4 linii), zamiast przewijać jedną linię.
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight + 3, 110)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                wyslij(pole);
              }
            }}
            rows={1}
            placeholder="Napisz, czego szukasz…"
            aria-label="Twoje pytanie"
            className="max-h-[110px] min-h-[44px] flex-1 resize-none rounded-xl border-[1.5px] border-ink px-3 py-2.5 text-[16px] outline-none md:text-[14px]"
          />
          <button type="submit" disabled={pisze || !pole.trim()} aria-label="Wyślij" className="h-[44px] w-[44px] shrink-0 rounded-xl bg-ink text-white disabled:opacity-40">
            ➤
          </button>
        </form>
        {widok?.klawiatura ? null : (
          <div className="flex items-center justify-between gap-2 px-3.5 pb-[calc(8px+env(safe-area-inset-bottom))] pt-0.5 text-[11px] text-ink-2">
            <span>Rozmowy zapisujemy anonimowo na 30 dni</span>
            <button type="button" onClick={() => setKontakt(true)} className="shrink-0 rounded-full border border-linia-2 bg-white px-3 py-1.5 text-[12.5px] font-bold text-ink hover:border-ink">
              ✉️ Zapytaj sprzedawcę
            </button>
          </div>
        )}
          </>
        )}
      </section>
      {kupTeraz ? <KupTeraz produkt={kupTeraz.produkt} rozmiar={kupTeraz.rozmiar} onZamknij={() => setKupTeraz(null)} /> : null}
    </>
  );
}
