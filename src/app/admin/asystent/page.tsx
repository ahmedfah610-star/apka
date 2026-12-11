"use client";

import { useCallback, useEffect, useState } from "react";
import { OPIS_ZNACZNIKA, type Filtr, type PodsumowanieRozmowy, type Statystyki } from "@/lib/asystent/panel";
import type { UstawieniaDoradcy } from "@/lib/asystent/magazyn";

type Dane = {
  tabela: boolean;
  bladTabeli: string | null;
  ustawienia: UstawieniaDoradcy;
  wylaczonyZmienna: boolean;
  kluczApi: boolean;
  statystyki: Statystyki;
  lista: PodsumowanieRozmowy[];
};
type Pelna = { id: string; utworzono: string; urzadzenie: string | null; strona: string | null; grupa: string | null; wiadomosci: { rola: string; tekst: string; karty?: string[] }[]; znaczniki: string[]; bez_wynikow: string[]; ocena: number | null; koszt_usd: number; tokeny_we: number; tokeny_wy: number; sprawdzone: boolean };

const zl = (n: number) => `${n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`;
const KURS_USD = 4; // orientacyjnie, do pokazania kosztu w złotówkach
const kiedy = (iso: string) => {
  const d = new Date(iso);
  const godz = d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return `dziś ${godz}`;
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return `wczoraj ${godz}`;
  return `${d.toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} ${godz}`;
};
const KOLOR: Record<string, string> = {
  "zla-ocena": "bg-[oklch(95%_0.04_25)] text-[oklch(45%_0.17_25)]",
  cena: "bg-[oklch(95%_0.05_70)] text-[oklch(45%_0.12_60)]",
  blad: "bg-[oklch(95%_0.04_25)] text-[oklch(45%_0.17_25)]",
  czlowiek: "bg-[oklch(95%_0.03_260)] text-[oklch(42%_0.12_260)]",
  "nie-znalazl": "bg-[oklch(95%_0.05_70)] text-[oklch(45%_0.12_60)]",
  "nie-na-temat": "bg-szary text-ink-2",
  zakup: "bg-[#e6f3ec] text-[#0f7a55]",
};

function Kafel({ tytul, wartosc, opis, alarm }: { tytul: string; wartosc: string; opis?: string; alarm?: boolean }) {
  return (
    <div className={`rounded-xl border bg-white px-4 py-3 ${alarm ? "border-[oklch(75%_0.12_60)]" : "border-linia"}`}>
      <p className="text-[12px] font-semibold text-ink-2">{tytul}</p>
      <p className="mt-0.5 text-[22px] font-extrabold tracking-tight">{wartosc}</p>
      {opis ? <p className="text-[12px] text-ink-2">{opis}</p> : null}
    </div>
  );
}

function Ustawienia({ u, onZapis }: { u: UstawieniaDoradcy; onZapis: (u: UstawieniaDoradcy) => Promise<string> }) {
  const [w, setW] = useState(u);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const zmienione = JSON.stringify(w) !== JSON.stringify(u);
  return (
    <details className="mb-5 rounded-xl border border-linia bg-white px-4 py-3">
      <summary className="cursor-pointer text-[14px] font-bold">Ustawienia doradcy</summary>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <label className="flex items-center gap-2.5 text-[14px]">
          <input type="checkbox" checked={w.wlaczony} onChange={(e) => setW({ ...w, wlaczony: e.target.checked })} className="h-4 w-4" />
          Doradca włączony w sklepie
        </label>
        <label className="text-[14px]">
          Test A/B — doradcę widzi <strong>{w.procent}%</strong> odwiedzających
          <input type="range" min={0} max={100} step={5} value={w.procent} onChange={(e) => setW({ ...w, procent: Number(e.target.value) })} className="mt-1 block w-full" />
          <span className="text-[12px] text-ink-2">Druga część nie widzi go wcale — porównasz, która grupa częściej kupuje. 100% = wszyscy.</span>
        </label>
        <label className="text-[14px] md:col-span-2">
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

function Rozmowa({ id, onZamknij, onSprawdzone }: { id: string; onZamknij: () => void; onSprawdzone: (id: string, s: boolean) => void }) {
  const [r, setR] = useState<Pelna | null>(null);
  const [blad, setBlad] = useState("");
  useEffect(() => {
    fetch(`/api/admin/asystent?id=${id}`)
      .then((x) => x.json())
      .then((d) => (d.ok ? setR(d.rozmowa) : setBlad(d.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Brak połączenia."));
  }, [id]);
  async function oznacz(s: boolean) {
    const x = await fetch("/api/admin/asystent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ akcja: s ? "sprawdzone" : "do-sprawdzenia", id }) });
    if (x.ok) {
      setR((p) => (p ? { ...p, sprawdzone: s } : p));
      onSprawdzone(id, s);
    }
  }
  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/30" onClick={(e) => e.target === e.currentTarget && onZamknij()}>
      <div className="flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-linia px-4 py-3">
          <div className="min-w-0">
            <p className="text-[15px] font-bold">Rozmowa{r ? ` · ${kiedy(r.utworzono)}` : ""}</p>
            {r ? (
              <p className="truncate text-[12px] text-ink-2">
                {r.urzadzenie} · {r.strona} · grupa {r.grupa} · {(Number(r.koszt_usd) * KURS_USD * 100).toFixed(1)} gr · {r.tokeny_we + r.tokeny_wy} tokenów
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
        {r ? (
          <div className="border-t border-linia px-4 py-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {r.znaczniki.map((z) => (
                <span key={z} className={`rounded-md px-2 py-0.5 text-[11.5px] font-semibold ${KOLOR[z] ?? "bg-szary"}`}>
                  {OPIS_ZNACZNIKA[z] ?? z}
                </span>
              ))}
              {r.bez_wynikow.length ? <span className="text-[12px] text-ink-2">Szukał(a): {r.bez_wynikow.join(", ")}</span> : null}
            </div>
            {r.sprawdzone ? (
              <button type="button" onClick={() => oznacz(false)} className="rounded-lg border border-linia-2 px-3 py-2 text-[13px] font-semibold">
                ✓ Sprawdzone — cofnij
              </button>
            ) : (
              <button type="button" onClick={() => oznacz(true)} className="rounded-lg bg-ink px-4 py-2 text-[13px] font-bold text-white">
                Sprawdzone, OK
              </button>
            )}
            <p className="mt-2 text-[12px] text-ink-2">Coś odpowiedział źle? Dopisz poprawkę w „Wskazówkach dla doradcy” — zastosuje ją w kolejnych rozmowach.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function AdminAsystent() {
  const [dni, setDni] = useState(7);
  const [filtr, setFiltr] = useState<Filtr>("sprawdz");
  const [d, setD] = useState<Dane | null>(null);
  const [blad, setBlad] = useState("");
  const [otwarta, setOtwarta] = useState<string | null>(null);

  const wczytaj = useCallback(() => {
    fetch(`/api/admin/asystent?dni=${dni}&filtr=${filtr}`)
      .then((r) => r.json())
      .then((x) => (x.ok ? setD(x) : setBlad(x.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Nie udało się wczytać."));
  }, [dni, filtr]);
  useEffect(wczytaj, [wczytaj]);

  async function zapisz(u: UstawieniaDoradcy): Promise<string> {
    const r = await fetch("/api/admin/asystent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ akcja: "ustawienia", ustawienia: u }) });
    const x = (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string; ustawienia?: UstawieniaDoradcy };
    if (!x.ok) return x.blad || "Nie udało się zapisać.";
    setD((p) => (p && x.ustawienia ? { ...p, ustawienia: x.ustawienia } : p));
    return "✓ Zapisane";
  }

  const s = d?.statystyki;
  const ocen = s ? s.oceny.dobre + s.oceny.zle : 0;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Doradca AI</h1>
          {d ? (
            <p className="text-[14px] text-ink-2">
              {d.wylaczonyZmienna ? "● Wyłączony zmienną ASYSTENT_WYLACZONY" : d.ustawienia.wlaczony ? "● Włączony" : "○ Wyłączony"} · test A/B: {d.ustawienia.procent}% odwiedzających
              {!d.kluczApi ? " · brak ANTHROPIC_API_KEY w Vercel!" : ""}
            </p>
          ) : null}
        </div>
        <select value={dni} onChange={(e) => setDni(Number(e.target.value))} className="rounded-lg border border-linia-2 bg-white px-3 py-2 text-[14px]">
          <option value={1}>Dziś i wczoraj</option>
          <option value={7}>Ostatnie 7 dni</option>
          <option value={30}>Ostatnie 30 dni</option>
        </select>
      </div>

      {blad ? <p className="mb-4 text-[14px] text-cena">{blad}</p> : null}
      {!d && !blad ? <p className="text-[14px] text-ink-2">Wczytywanie…</p> : null}
      {d && !d.tabela ? (
        <div className="mb-5 rounded-xl border border-[oklch(75%_0.12_60)] bg-[oklch(97%_0.03_80)] px-4 py-3 text-[14px]">
          <strong>Rozmowy nie są jeszcze zapisywane.</strong> Doradca działa, ale żeby widzieć rozmowy, uruchom raz plik <code>supabase/asystent.sql</code> w Supabase → SQL
          Editor.
        </div>
      ) : null}

      {d && s ? (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kafel tytul="Rozmowy" wartosc={String(s.rozmowy)} opis={`${s.pytania} pytań · 📱 ${s.urzadzenia.telefon} / 💻 ${s.urzadzenia.komputer}`} />
            <Kafel tytul="Zakończone zakupem" wartosc={String(s.zakupy.liczba)} opis={s.rozmowy ? `${Math.round((s.zakupy.liczba / s.rozmowy) * 100)}% rozmów · ${zl(s.zakupy.kwota)}` : "—"} />
            <Kafel tytul="Do sprawdzenia" wartosc={String(s.doSprawdzenia)} opis="oznaczone automatycznie" alarm={s.doSprawdzenia > 0} />
            <Kafel tytul="Ocena klientów" wartosc={ocen ? `👍 ${Math.round((s.oceny.dobre / ocen) * 100)}%` : "—"} opis={`${ocen} ocen`} />
            <Kafel tytul="Koszt (Haiku 5.5)" wartosc={zl(s.kosztUsd * KURS_USD)} opis={s.rozmowy ? `≈${((s.kosztUsd * KURS_USD * 100) / s.rozmowy).toFixed(1)} gr / rozmowę` : `$${s.kosztUsd.toFixed(3)}`} />
            <Kafel
              tytul="Test A/B — zamówienia"
              wartosc={`${s.ab.z.zamowienia} vs ${s.ab.bez.zamowienia}`}
              opis={`z doradcą ${zl(s.ab.z.kwota)} · bez ${zl(s.ab.bez.kwota)}`}
            />
          </div>
          {d.ustawienia.procent > 0 && d.ustawienia.procent < 100 && d.ustawienia.procent !== 50 ? (
            <p className="-mt-3 mb-4 text-[12px] text-ink-2">
              Uwaga: grupy nie są równe ({d.ustawienia.procent}% / {100 - d.ustawienia.procent}%) — porównuj zamówienia proporcjonalnie.
            </p>
          ) : null}

          <Ustawienia key={JSON.stringify(d.ustawienia)} u={d.ustawienia} onZapis={zapisz} />

          {s.brakujace.length ? (
            <div className="mb-5 rounded-xl border border-linia bg-white px-4 py-3">
              <p className="mb-2 text-[14px] font-bold">Czego szukają, a nie mamy</p>
              <div className="flex flex-wrap gap-1.5">
                {s.brakujace.map((b) => (
                  <span key={b.fraza} className="rounded-full bg-szary px-2.5 py-1 text-[12.5px]">
                    {b.fraza} <strong>×{b.ile}</strong>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mb-3 flex flex-wrap gap-2">
            {(
              [
                ["sprawdz", `Do sprawdzenia (${s.doSprawdzenia})`],
                ["wszystkie", "Wszystkie"],
                ["zakup", "Z zakupem"],
                ["zle", "👎 Ocenione źle"],
                ["brak", "Nie znalazł produktu"],
                ["poza", "Nie na temat"],
              ] as [Filtr, string][]
            ).map(([k, t]) => (
              <button
                key={k}
                onClick={() => setFiltr(k)}
                className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold ${filtr === k ? "border-akcent bg-akcent-2 text-akcent" : "border-linia-2 bg-white text-ink"}`}
              >
                {t}
              </button>
            ))}
          </div>

          {d.lista.length === 0 ? (
            <div className="rounded-xl border border-linia bg-white px-5 py-8 text-center text-[14px] text-ink-2">
              {filtr === "sprawdz" ? "✓ Nic do sprawdzenia." : "Brak rozmów w tym okresie."}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-linia bg-white">
              {d.lista.map((p) => (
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
                  <span className="flex shrink-0 flex-wrap gap-1">
                    {p.znaczniki.map((z) => (
                      <span key={z} className={`rounded-md px-2 py-0.5 text-[11.5px] font-semibold ${KOLOR[z] ?? "bg-szary"}`}>
                        {z === "zakup" && p.zakup ? `✓ Zakup ${zl(p.zakup)}` : (OPIS_ZNACZNIKA[z] ?? z)}
                      </span>
                    ))}
                    {p.ocena === 1 ? <span className="text-[13px]">👍</span> : null}
                    {p.sprawdzone ? <span className="text-[11.5px] text-ink-2">✓ sprawdzone</span> : null}
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 text-[12px] text-ink-2">Rozmowy są anonimowe (e-maile i telefony zamaskowane) i kasują się same po 30 dniach. Koszt w zł liczony orientacyjnie po 4 zł/$.</p>
        </>
      ) : null}

      {otwarta ? (
        <Rozmowa
          id={otwarta}
          onZamknij={() => setOtwarta(null)}
          onSprawdzone={(id, ok) => setD((p) => (p ? { ...p, lista: p.lista.map((x) => (x.id === id ? { ...x, sprawdzone: ok, doSprawdzenia: ok ? false : x.doSprawdzenia } : x)) } : p))}
        />
      ) : null}
    </div>
  );
}
