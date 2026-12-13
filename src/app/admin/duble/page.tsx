"use client";

import { useEffect, useMemo, useState } from "react";
import { LinkiProduktow, type Link } from "@/components/LinkiProduktow";

type Prod = { reczna?: boolean; id: string; nazwa: string; kolor: string | null; cena: number; rozmiary: string[]; zdjecie: string | null; zdjecia: string[]; stan: number };
type Oferta = { oferta: string; rozmiar: string | null; status: string; sztuk: number | null; cena: number | null; blad?: string };

const mini = (u: string | null | undefined) => (u ? u.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s180/") : "");
const SPODNIE = /spodni|legging|dres|jogger|ogrodniczk|półśpioch|szorty|spodenk/i;

async function wyslij(body: Record<string, unknown>): Promise<{ ok?: boolean; blad?: string; oferty?: Record<string, Oferta[]>; linki?: Link[]; cena?: { ok: boolean; cena?: number; bylo?: number; zmieniono?: boolean; uwaga?: string; blad?: string } | null }> {
  try {
    const r = await fetch("/api/admin/duble", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string };
  } catch {
    return { ok: false, blad: "Brak połączenia." };
  }
}

function opisOferty(o: Oferta) {
  if (o.blad) return `${o.rozmiar ?? "—"}: ${o.blad}`;
  const st = o.status === "ACTIVE" ? "aktywna" : o.status === "ENDED" ? "zakończona" : o.status === "INACTIVE" ? "nieaktywna" : o.status;
  return `${o.rozmiar ?? "—"}: ${st}${o.sztuk != null ? `, ${o.sztuk} szt.` : ""}${o.cena != null ? `, ${o.cena} zł` : ""}`;
}

type Decyzja = "scal" | "usun" | "zostaw";
const DECYZJE: [Decyzja, string][] = [
  ["scal", "Scal (dołącz rozmiary)"],
  ["usun", "Usuń (bez rozmiarów)"],
  ["zostaw", "Zostaw osobno"],
];

function Grupa({ g, onGotowe, uwaga }: { g: Prod[]; onGotowe: () => void; uwaga?: string }) {
  const [glowny, setGlowny] = useState(g[0].id);
  const [oferty, setOferty] = useState<Record<string, Oferta[]> | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [scalony, setScalony] = useState<Link[] | null>(null);
  const [cenaPo, setCenaPo] = useState("");
  // Co zrobić z każdym dublem: dołączyć (z rozmiarami), usunąć (bez rozmiarów) albo zostawić osobno.
  const [co, setCo] = useState<Record<string, Decyzja>>({});
  const decyzja = (id: string): Decyzja => co[id] ?? "scal";
  const inne = g.filter((p) => p.id !== glowny);
  const doScalenia = inne.filter((p) => decyzja(p.id) === "scal");
  const doUsuniecia = inne.filter((p) => decyzja(p.id) === "usun");
  const osobno = inne.filter((p) => decyzja(p.id) === "zostaw");
  const ceny = new Set(g.map((p) => p.cena)).size > 1;
  const gl = g.find((p) => p.id === glowny)!;
  // Podgląd wyniku: jeden produkt ze wszystkimi rozmiarami (stan rozmiaru — większy z dubli).
  const poScaleniu = (() => {
    const sr = new Map<string, number>();
    for (const p of [gl, ...doScalenia]) for (const r of p.rozmiary) sr.set(r, Math.max(sr.get(r) ?? 0, p.rozmiary.length === 1 ? p.stan : 0));
    return [...sr.keys()].sort((a, b) => a.localeCompare(b, "pl", { numeric: true }));
  })();

  async function akcja(body: Record<string, unknown>, tekst: string) {
    setBusy(true);
    setInfo(tekst);
    const d = await wyslij(body);
    setBusy(false);
    if (!d.ok) return setInfo(d.blad || "Nie udało się.");
    if (d.oferty) {
      setOferty(d.oferty);
      setInfo("");
    } else if (d.linki?.length) {
      setScalony(d.linki);
      const c = d.cena;
      setCenaPo(
        !c ? "" : !c.ok ? `Cena bez zmian: ${c.blad}` : c.zmieniono ? `Cena zgodnie z Allegro: ${c.bylo} → ${c.cena} zł.` : `Cena zgodna z Allegro (${c.cena ?? c.bylo} zł).`,
      );
      if (c?.uwaga) setCenaPo((t) => `${t} ${c.uwaga}.`);
      setInfo("");
    } else onGotowe();
  }
  if (scalony)
    return (
      <div className="rounded-xl border border-linia bg-white p-4">
        <p className="mb-2 text-[13.5px] font-bold text-[oklch(45%_0.13_150)]">✓ Zapisane — z {g.length} kart został jeden produkt (pozostałe ukryte, ich linki prowadzą tutaj):</p>
        <LinkiProduktow linki={scalony} />
        {cenaPo ? <p className="mt-2 text-[13px] font-semibold">{cenaPo}</p> : null}
        <button type="button" onClick={onGotowe} className="mt-2 rounded-lg bg-ink px-3 py-1.5 text-[13px] font-bold text-white">
          Gotowe
        </button>
      </div>
    );
  return (
    <div className="rounded-xl border border-linia bg-white p-4">
      {uwaga ? <p className="mb-1 text-[13px] font-semibold text-akcent">Automatycznie: {uwaga}</p> : null}
      {g.some((p) => p.reczna) ? (
        <p className="mb-1 text-[13px] font-semibold text-akcent">Do Twojej decyzji: podobne zdjęcia, ale nie identyczne (np. inna nazwa koloru) — automat tego nie scala.</p>
      ) : null}
      <p className="mb-2 text-[13px] text-ink-2">
        {g.length} produkty — ten sam kolor i to samo zdjęcie główne.{" "}
        {ceny ? <strong className="text-cena">Różne ceny — po scaleniu sklep ustawi cenę z aktywnych ofert na Allegro.</strong> : null}
      </p>
      <div className="flex flex-wrap gap-3">
        {g.map((p) => (
          <div key={p.id} className={`w-[260px] rounded-lg border-2 p-2 text-[12.5px] ${glowny === p.id ? "border-ink" : decyzja(p.id) === "zostaw" ? "border-linia" : "border-linia bg-szary/30"}`}>
            <label className="cursor-pointer">
              <input type="radio" className="mr-1.5" checked={glowny === p.id} onChange={() => setGlowny(p.id)} />
              <span className="font-bold">{glowny === p.id ? "Zostaje (główny)" : "Ustaw jako główny"}</span>
            </label>
            {glowny !== p.id ? (
              <div className="mt-1 flex flex-col gap-0.5">
                {DECYZJE.map(([k, opis]) => (
                  <label key={k} className={`cursor-pointer ${decyzja(p.id) === k ? "font-bold" : ""}`}>
                    <input type="radio" className="mr-1.5" checked={decyzja(p.id) === k} onChange={() => setCo((c) => ({ ...c, [p.id]: k }))} />
                    {opis}
                  </label>
                ))}
              </div>
            ) : null}
            <div className="my-1.5 flex gap-1">
              {(p.zdjecia.length ? p.zdjecia : [p.zdjecie]).slice(0, 3).map((z, i) =>
                // eslint-disable-next-line @next/next/no-img-element
                z ? <img key={i} src={mini(z)} alt="" className="h-[72px] rounded border border-linia object-contain" loading="lazy" /> : null,
              )}
            </div>
            <a href={`/produkty/${p.id}`} target="_blank" rel="noreferrer" className="font-semibold underline">
              {p.nazwa.slice(0, 60)} ↗
            </a>
            <p className="mt-0.5">
              <strong>{p.cena} zł</strong> · {p.kolor ?? "—"} · stan {p.stan}
            </p>
            <p className="text-ink-2">rozm. {p.rozmiary.join(", ") || "—"}</p>
            {oferty ? (
              <ul className="mt-1 border-t border-linia pt-1 text-[11.5px]">
                {(oferty[p.id] ?? []).length ? (
                  oferty[p.id].map((o) => (
                    <li key={o.oferta} className={o.status === "ACTIVE" ? "text-[oklch(45%_0.13_150)]" : "text-cena"}>
                      {opisOferty(o)}
                    </li>
                  ))
                ) : (
                  <li className="text-cena">brak powiązanych ofert Allegro</li>
                )}
              </ul>
            ) : null}
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-lg bg-szary/50 px-3 py-2 text-[13px]">
        Po zapisaniu: <strong>„{gl.nazwa.slice(0, 50)}”</strong> (cena z Allegro) z rozmiarami: <strong>{poScaleniu.join(", ") || "—"}</strong>
        {doScalenia.length ? ` · dołączone: ${doScalenia.length}` : ""}
        {doUsuniecia.length ? ` · usunięte: ${doUsuniecia.length}` : ""}
        {osobno.length ? ` · zostają osobno: ${osobno.length}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => akcja({ akcja: "sprawdz", ids: g.map((p) => p.id) }, "Sprawdzam oferty na Allegro…")}
          className="rounded-lg border-[1.5px] border-ink px-3 py-2 text-[13px] font-bold disabled:opacity-50"
        >
          Sprawdź na Allegro
        </button>
        <button
          type="button"
          disabled={busy || !(doScalenia.length + doUsuniecia.length)}
          onClick={() =>
            akcja(
              { akcja: "scal", glowny, inne: [...doScalenia, ...doUsuniecia].map((p) => p.id), usun: doUsuniecia.map((p) => p.id), zostaw: osobno.map((p) => p.id) },
              "Zapisuję…",
            )
          }
          className="rounded-lg bg-ink px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50"
        >
          Zapisz
        </button>
        <button type="button" disabled={busy} onClick={() => akcja({ akcja: "nie-duble", ids: g.map((p) => p.id) }, "Zapisuję…")} className="text-[13px] text-ink-2 underline">
          To nie duble
        </button>
        {info ? <span className="text-[13px] font-semibold text-ink-2">{info}</span> : null}
      </div>
    </div>
  );
}

export default function Duble() {
  const [grupy, setGrupy] = useState<Prod[][] | null>(null);
  const [raport, setRaport] = useState<{ czas: string; grup: number; uporzadkowane: number; ukryte: number; scalone: number; pominiete: number; bledy: number } | null>(null);
  const [blad, setBlad] = useState("");
  const [tylkoSpodnie, setTylkoSpodnie] = useState(false);
  const [uwagi, setUwagi] = useState<Record<string, string>>({});
  const [auto, setAuto] = useState<{ i: number; n: number; ukryte: number; scalone: number; zostalo: number; bledy: number; koniec: boolean } | null>(null);
  useEffect(() => {
    fetch("/api/admin/duble")
      .then((r) => r.json())
      .then((x) => {
        if (!x.ok) return setBlad(x.blad || "Nie udało się wczytać.");
        setGrupy(x.grupy);
        setRaport(x.raport ?? null);
      })
      .catch(() => setBlad("Nie udało się wczytać."));
  }, []);
  const widoczne = useMemo(() => (grupy ?? []).filter((g) => !tylkoSpodnie || g.some((p) => SPODNIE.test(p.nazwa))), [grupy, tylkoSpodnie]);
  const klucz = (g: Prod[]) => g.map((p) => p.id).join(",");

  // „Uporządkuj automatycznie”: grupa po grupie (każda to kilka zapytań do Allegro).
  async function uporzadkujWszystkie() {
    const lista = widoczne.filter((g) => !g.some((p) => p.reczna)); // „do decyzji” tylko ręcznie
    const st = { i: 0, n: lista.length, ukryte: 0, scalone: 0, zostalo: 0, bledy: 0, koniec: false };
    setAuto({ ...st });
    for (const g of lista) {
      st.i++;
      type Plan = { glowny: string | null; scal: string[]; nieaktualne: string[]; zostaja: string[]; powod?: string };
      const r = await fetch("/api/admin/duble", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ akcja: "auto", ids: g.map((p) => p.id) }) })
        .then((x) => x.json())
        .catch(() => ({ ok: false })) as { ok?: boolean; blad?: string; plan?: Plan };
      if (!r.ok || !r.plan) {
        st.bledy++;
        setUwagi((u) => ({ ...u, [klucz(g)]: r.blad || "nie udało się sprawdzić — spróbuj ręcznie" }));
      } else {
        const pl = r.plan;
        st.ukryte += pl.nieaktualne.length;
        st.scalone += pl.scal.length;
        const zostaje = pl.glowny ? g.filter((p) => p.id === pl.glowny || pl.zostaja.includes(p.id)) : g;
        if (zostaje.length < 2) setGrupy((x) => (x ?? []).filter((y) => klucz(y) !== klucz(g)));
        else {
          st.zostalo++;
          setGrupy((x) => (x ?? []).map((y) => (klucz(y) === klucz(g) ? zostaje : y)));
          if (pl.powod) setUwagi((u) => ({ ...u, [klucz(zostaje)]: pl.powod! }));
        }
      }
      setAuto({ ...st });
    }
    setAuto({ ...st, koniec: true });
  }

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight">Duble</h1>
      <p className="mb-4 max-w-3xl text-[14px] text-ink-2">
        Ta sama rzecz pokazana w sklepie jako kilka produktów (ten sam kolor i to samo zdjęcie główne). „Sprawdź na Allegro” pokaże, które oferty są aktywne, ile mają sztuk
        i w jakiej cenie. „Scal w jeden” łączy rozmiary i stany w zaznaczonym produkcie, przepina oferty Allegro, a duble ukrywa (ich adresy prowadzą do produktu, który
        zostaje). Synchronizacja o 21:00 ani import tego nie cofną.
      </p>
      {raport ? (
        <p className="mb-4 rounded-lg border border-linia bg-white px-3 py-2 text-[13px]">
          Ostatnie automatyczne porządkowanie: {new Date(raport.czas).toLocaleString("pl-PL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} — uporządkowane grupy:{" "}
          <strong>{raport.uporzadkowane}</strong> (ukryte: {raport.ukryte}, scalone: {raport.scalone}){raport.pominiete ? ` · bez aktywnej oferty: ${raport.pominiete}` : ""}
          {raport.bledy ? ` · błędy: ${raport.bledy}` : ""}
        </p>
      ) : null}
      {blad ? <p className="text-cena">{blad}</p> : null}
      {!grupy && !blad ? <p className="text-ink-2">Szukam dubli (chwilę to trwa — porównuję zdjęcia)…</p> : null}
      {grupy ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-4 text-[14px]">
            <strong>
              {widoczne.length} grup, {widoczne.reduce((s, g) => s + g.length - 1, 0)} dubli
            </strong>
            <button
              type="button"
              disabled={!!auto && !auto.koniec}
              onClick={uporzadkujWszystkie}
              className="rounded-lg bg-ink px-3.5 py-2 text-[13px] font-bold text-white disabled:opacity-50"
            >
              {auto && !auto.koniec ? `Porządkuję… ${auto.i}/${auto.n}` : `Uporządkuj automatycznie (${widoczne.length})`}
            </button>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={tylkoSpodnie} onChange={(e) => setTylkoSpodnie(e.target.checked)} /> tylko spodnie / dresy / legginsy
            </label>
          </div>
          <p className="-mt-2 mb-4 max-w-3xl text-[12.5px] text-ink-2">
            Automatycznie: sklep sprawdza oferty każdej grupy na Allegro. Produkty bez aktywnej oferty ukrywa (adres prowadzi do aktywnego), aktywne scala w jeden,
            a stany i cenę ustawia z aktualnych ofert Allegro. To samo dzieje się codziennie wieczorem (po synchronizacji stanów) dla nowych dubli.
          </p>
          {auto ? (
            <p className="mb-4 rounded-lg bg-szary/50 px-3 py-2 text-[13.5px]">
              {auto.koniec ? "✓ Gotowe. " : `Grupa ${auto.i} z ${auto.n}. `}
              Ukryte nieaktualne: <strong>{auto.ukryte}</strong> · scalone: <strong>{auto.scalone}</strong> · zostało do sprawdzenia: <strong>{auto.zostalo}</strong>
              {auto.bledy ? ` · nie udało się: ${auto.bledy}` : ""}
            </p>
          ) : null}
          <div className="flex flex-col gap-3">
            {widoczne.length ? (
              widoczne.map((g) => <Grupa key={klucz(g)} g={g} uwaga={uwagi[klucz(g)]} onGotowe={() => setGrupy((x) => (x ?? []).filter((y) => klucz(y) !== klucz(g)))} />)
            ) : (
              <p className="text-[14px] text-ink-2">✓ Brak dubli.</p>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
