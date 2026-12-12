"use client";

import { useEffect, useState } from "react";
import { czyTestowa, type PodsumowanieRozmowy } from "@/lib/asystent/panel";
import type { UstawieniaDoradcy } from "@/lib/asystent/magazyn";

type Dane = {
  tabela: boolean;
  ustawienia: UstawieniaDoradcy;
  wylaczonyZmienna: boolean;
  kluczApi: boolean;
  lista: PodsumowanieRozmowy[];
};
type Pelna = { id: string; utworzono: string; urzadzenie: string | null; strona: string | null; grupa: string | null; wiadomosci: { rola: string; tekst: string; karty?: string[] }[] };

const zl = (n: number) => `${n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;
const kiedy = (iso: string) => {
  const d = new Date(iso);
  const godz = d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return `dziś ${godz}`;
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return `wczoraj ${godz}`;
  return `${d.toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} ${godz}`;
};

const ZnakTestu = () => (
  <span className="ml-1.5 rounded-md bg-[oklch(94%_0.05_300)] px-2 py-0.5 align-[2px] text-[11px] font-bold text-[oklch(42%_0.14_300)]" title="Pytania testowe zadane przez Claude podczas sprawdzania doradcy — nie klient">
    🧪 TEST (Claude)
  </span>
);

function Ustawienia({ u, onZapis }: { u: UstawieniaDoradcy; onZapis: (u: UstawieniaDoradcy) => Promise<string> }) {
  const [w, setW] = useState(u);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const zmienione = JSON.stringify(w) !== JSON.stringify(u);
  return (
    <details className="mb-5 rounded-xl border border-linia bg-white px-4 py-3">
      <summary className="cursor-pointer text-[14px] font-bold">Ustawienia doradcy</summary>
      <div className="mt-3 grid gap-4">
        <label className="flex items-center gap-2.5 text-[14px]">
          <input type="checkbox" checked={w.wlaczony} onChange={(e) => setW({ ...w, wlaczony: e.target.checked })} className="h-4 w-4" />
          Doradca włączony w sklepie
        </label>
        <label className="text-[14px]">
          Wskazówki dla doradcy (np. „W tym tygodniu polecaj komplety świąteczne”, „Body XYZ szyte jest na mniejszy rozmiar”)
          <textarea
            value={w.wskazowki}
            onChange={(e) => setW({ ...w, wskazowki: e.target.value.slice(0, 3000) })}
            rows={4}
            className="mt-1 block w-full rounded-lg border border-linia-2 px-3 py-2 text-[14px]"
            placeholder="Każda wskazówka w osobnej linii. Doradca stosuje je od razu (do 1 minuty)."
          />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          disabled={!zmienione || busy}
          onClick={async () => {
            setBusy(true);
            setInfo(await onZapis(w));
            setBusy(false);
          }}
          className="rounded-lg bg-ink px-4 py-2 text-[13.5px] font-bold text-white disabled:opacity-40"
        >
          Zapisz
        </button>
        {info ? <span className="text-[13px] text-ink-2">{info}</span> : null}
      </div>
    </details>
  );
}

function Rozmowa({ id, onZamknij }: { id: string; onZamknij: () => void }) {
  const [r, setR] = useState<Pelna | null>(null);
  const [blad, setBlad] = useState("");
  useEffect(() => {
    fetch(`/api/admin/asystent?id=${id}`)
      .then((x) => x.json())
      .then((d) => (d.ok ? setR(d.rozmowa) : setBlad(d.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Brak połączenia."));
  }, [id]);
  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/30" onClick={(e) => e.target === e.currentTarget && onZamknij()}>
      <div className="flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-linia px-4 py-3">
          <div className="min-w-0">
            <p className="text-[15px] font-bold">
              Rozmowa{r ? ` · ${kiedy(r.utworzono)}` : ""}
              {r && czyTestowa(r) ? <ZnakTestu /> : null}
            </p>
            {r ? (
              <p className="truncate text-[12px] text-ink-2">
                {r.urzadzenie} · {r.strona}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onZamknij} aria-label="Zamknij" className="px-2 text-[20px] text-ink-2">
            ✕
          </button>
        </div>
        <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#fafafa] px-4 py-4">
          {blad ? <p className="text-[14px] text-cena">{blad}</p> : null}
          {!r && !blad ? <p className="text-[14px] text-ink-2">Wczytywanie…</p> : null}
          {r?.wiadomosci.map((w, i) => (
            <div
              key={i}
              className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[13.5px] leading-relaxed ${
                w.rola === "klient" ? "ml-auto rounded-br-md bg-ink text-white" : "rounded-bl-md border border-linia bg-white"
              }`}
            >
              {w.tekst || <em className="text-ink-2">(brak tekstu)</em>}
              {w.karty?.length ? (
                <span className="mt-1.5 block text-[12px] text-ink-2">
                  Pokazane produkty:{" "}
                  {w.karty.map((k) => {
                    const [pid, rozm] = k.split("|");
                    return (
                      <a key={k} href={`/produkty/${pid}`} target="_blank" rel="noreferrer" className="mr-1.5 underline">
                        {pid}
                        {rozm ? ` (${rozm})` : ""}
                      </a>
                    );
                  })}
                </span>
              ) : null}
            </div>
          ))}
        </div>
        <p className="border-t border-linia px-4 py-3 text-[12px] text-ink-2">Coś odpowiedział źle? Dopisz poprawkę w „Wskazówkach dla doradcy” — zastosuje ją w kolejnych rozmowach.</p>
      </div>
    </div>
  );
}

export default function AdminAsystent() {
  const [d, setD] = useState<Dane | null>(null);
  const [blad, setBlad] = useState("");
  const [otwarta, setOtwarta] = useState<string | null>(null);
  const [bezTestow, setBezTestow] = useState(true);

  useEffect(() => {
    fetch("/api/admin/asystent?dni=30&filtr=wszystkie")
      .then((r) => r.json())
      .then((x) => (x.ok ? setD(x) : setBlad(x.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Nie udało się wczytać."));
  }, []);

  async function zapisz(u: UstawieniaDoradcy): Promise<string> {
    const r = await fetch("/api/admin/asystent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ akcja: "ustawienia", ustawienia: { ...u, procent: 100 } }) });
    const x = (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string; ustawienia?: UstawieniaDoradcy };
    if (!x.ok) return x.blad || "Nie udało się zapisać.";
    setD((p) => (p && x.ustawienia ? { ...p, ustawienia: x.ustawienia } : p));
    return "✓ Zapisane";
  }

  const lista = d?.lista ?? [];
  const testy = lista.filter((p) => p.test).length;
  const klienci = lista.length - testy;
  const widoczne = bezTestow ? lista.filter((p) => !p.test) : lista;

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight">Doradca AI</h1>
        {d ? (
          <p className="text-[14px] text-ink-2">
            {d.wylaczonyZmienna ? "● Wyłączony zmienną ASYSTENT_WYLACZONY" : d.ustawienia.wlaczony ? "● Włączony" : "○ Wyłączony"}
            {!d.kluczApi ? " · brak ANTHROPIC_API_KEY w Vercel!" : ""}
            {d.tabela ? ` · ${klienci} ${klienci === 1 ? "rozmowa" : "rozmów"} klientów z ostatnich 30 dni` : ""}
          </p>
        ) : null}
      </div>

      {blad ? <p className="mb-4 text-[14px] text-cena">{blad}</p> : null}
      {!d && !blad ? <p className="text-[14px] text-ink-2">Wczytywanie…</p> : null}
      {d && !d.tabela ? (
        <div className="mb-5 rounded-xl border border-[oklch(75%_0.12_60)] bg-[oklch(97%_0.03_80)] px-4 py-3 text-[14px]">
          <strong>Rozmowy nie są jeszcze zapisywane.</strong> Doradca działa, ale żeby widzieć rozmowy, uruchom raz plik <code>supabase/asystent.sql</code> w Supabase → SQL
          Editor.
        </div>
      ) : null}

      {d ? (
        <>
          <Ustawienia key={JSON.stringify(d.ustawienia)} u={d.ustawienia} onZapis={zapisz} />

          {testy > 0 ? (
            <label className="mb-3 flex w-fit items-center gap-2 text-[13.5px] text-ink-2">
              <input type="checkbox" checked={bezTestow} onChange={(e) => setBezTestow(e.target.checked)} className="h-4 w-4" />
              Ukryj rozmowy testowe ({testy})
            </label>
          ) : null}
          {widoczne.length === 0 ? (
            <div className="rounded-xl border border-linia bg-white px-5 py-8 text-center text-[14px] text-ink-2">{testy && bezTestow ? "Brak rozmów klientów z ostatnich 30 dni (są tylko testowe)." : "Brak rozmów z ostatnich 30 dni."}</div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-linia bg-white">
              {widoczne.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setOtwarta(p.id)}
                  className="flex w-full flex-col gap-1 border-b border-linia px-4 py-3 text-left last:border-b-0 hover:bg-szary/40 md:flex-row md:items-center md:gap-4"
                >
                  <span className="shrink-0 text-[12px] text-ink-2 md:w-[110px]">
                    {kiedy(p.utworzono)}
                    <br className="hidden md:block" /> <span className="md:hidden">· </span>
                    {p.urzadzenie ?? "—"} · {p.liczba} pyt.
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">„{p.pytanie}”</span>
                    <span className="block truncate text-[12.5px] text-ink-2">Doradca: {p.odpowiedz || "—"}</span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-1">
                    {p.test ? <ZnakTestu /> : null}
                    {p.zakup !== null ? <span className="rounded-md bg-[#e6f3ec] px-2 py-0.5 text-[11.5px] font-semibold text-[#0f7a55]">✓ Zakup {zl(p.zakup)}</span> : null}
                    {p.ocena === 1 ? <span className="text-[13px]">👍</span> : p.ocena === -1 ? <span className="text-[13px]">👎</span> : null}
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 text-[12px] text-ink-2">Rozmowy są anonimowe (e-maile i telefony zamaskowane) i kasują się same po 30 dniach.</p>
        </>
      ) : null}

      {otwarta ? <Rozmowa id={otwarta} onZamknij={() => setOtwarta(null)} /> : null}
    </div>
  );
}
