"use client";

import { useEffect, useState } from "react";

type Karta = { id: string; nazwa: string; kolor: string | null; cena: number; zdjecie: string | null; rozmiary: string[]; stan: number; model: string | null };

const mini = (u: string | null | undefined) => (u ? u.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s360/") : "");

async function wyslij(body: Record<string, unknown>): Promise<{ ok?: boolean; blad?: string }> {
  try {
    const r = await fetch("/api/admin/kolory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string };
  } catch {
    return { ok: false, blad: "Brak połączenia." };
  }
}

function Kafel({ k, zaznaczony, onZmiana, dol }: { k: Karta; zaznaczony?: boolean; onZmiana?: () => void; dol?: React.ReactNode }) {
  return (
    <div className={`w-[180px] rounded-lg border-2 p-1.5 text-[12px] ${zaznaczony ? "border-ink" : "border-linia"}`}>
      <label className={onZmiana ? "cursor-pointer" : ""}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {k.zdjecie ? <img src={mini(k.zdjecie)} alt="" className="h-[150px] w-full rounded bg-white object-contain" loading="lazy" /> : <div className="h-[150px]" />}
        <span className="mt-1 flex items-center gap-1.5">
          {onZmiana ? <input type="checkbox" checked={!!zaznaczony} onChange={onZmiana} /> : null}
          <strong>{k.kolor ?? "—"}</strong>
        </span>
      </label>
      <p className="text-ink-2">
        {k.cena} zł · rozm. {k.rozmiary.join(", ") || "—"} · stan {k.stan}
      </p>
      <a href={`/produkty/${k.id}`} target="_blank" rel="noreferrer" className="underline">
        zobacz ↗
      </a>
      {dol}
    </div>
  );
}

function Propozycja({ g, onGotowe }: { g: Karta[]; onGotowe: (polaczone: boolean) => void }) {
  const [zazn, setZazn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const kolory = g.filter((k) => zazn.includes(k.id)).map((k) => (k.kolor ?? "").toLowerCase());
  const powtorzony = new Set(kolory).size < kolory.length;
  async function akcja(body: Record<string, unknown>, polaczone: boolean) {
    setBusy(true);
    const d = await wyslij(body);
    setBusy(false);
    if (d.ok) onGotowe(polaczone);
    else setInfo(d.blad || "Nie udało się.");
  }
  return (
    <div className="rounded-xl border border-linia bg-white p-4">
      <p className="mb-2 text-[14px] font-bold">{g[0].nazwa}</p>
      <div className="flex flex-wrap gap-2">
        {g.map((k) => (
          <Kafel key={k.id} k={k} zaznaczony={zazn.includes(k.id)} onZmiana={() => setZazn((z) => (z.includes(k.id) ? z.filter((x) => x !== k.id) : [...z, k.id]))} />
        ))}
      </div>
      {powtorzony ? <p className="mt-2 text-[12.5px] font-semibold text-cena">Zaznaczony ten sam kolor dwa razy — w rodzinie każdy kolor występuje raz (to dubel — Produkty → Duble).</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy || zazn.length < 2}
          onClick={() => akcja({ akcja: "polacz", ids: zazn }, true)}
          className="rounded-lg bg-ink px-3 py-2 text-[13px] font-bold text-white disabled:opacity-40"
        >
          Połącz zaznaczone ({zazn.length})
        </button>
        <button type="button" disabled={busy} onClick={() => akcja({ akcja: "odrzuc", ids: g.map((k) => k.id) }, false)} className="text-[13px] text-ink-2 underline">
          To różne wzory
        </button>
        {info ? <span className="text-[13px] font-semibold text-cena">{info}</span> : null}
      </div>
    </div>
  );
}

export default function Kolory() {
  const [d, setD] = useState<{ propozycje: Karta[][]; rodziny: Karta[][] } | null>(null);
  const [blad, setBlad] = useState("");
  const [polaczono, setPolaczono] = useState(0);
  const wczytaj = () =>
    fetch("/api/admin/kolory")
      .then((r) => r.json())
      .then((x) => (x.ok ? setD(x) : setBlad(x.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Nie udało się wczytać."));
  useEffect(() => {
    void wczytaj();
  }, []);
  const klucz = (g: Karta[]) => g.map((k) => k.id).join(",");

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight">Kolory</h1>
      <p className="mb-5 max-w-3xl text-[14px] text-ink-2">
        Łączysz kolory tego samego wzoru w rodzinę. Każdy kolor zostaje osobnym produktem (swoje oferty Allegro, stany, zdjęcia, opis i cena) — na stronie produktu klient
        przełącza kolory kafelkami (zmienia się też opis), a na liście rodzina to jedna karta „N kolorów”. Nic nie łączy się samo. Synchronizacja i import tego nie cofną.
      </p>
      {blad ? <p className="text-cena">{blad}</p> : null}
      {!d && !blad ? <p className="text-ink-2">Wczytywanie…</p> : null}
      {d ? (
        <>
          <h2 className="mb-1 text-[18px] font-bold">Propozycje ({d.propozycje.length})</h2>
          <p className="mb-3 text-[13px] text-ink-2">
            Ta sama nazwa w kilku kolorach. Zaznacz kolory, które są TYM SAMYM wzorem, i kliknij „Połącz”. Pod jedną nazwą bywają różne wzory — wtedy „To różne wzory”.
            {polaczono ? <strong className="ml-1 text-[oklch(45%_0.13_150)]">Połączono: {polaczono}.</strong> : null}
          </p>
          <div className="mb-8 flex flex-col gap-3">
            {d.propozycje.length ? (
              d.propozycje.map((g) => (
                <Propozycja
                  key={klucz(g)}
                  g={g}
                  onGotowe={(p) => {
                    if (p) {
                      setPolaczono((n) => n + 1);
                      void wczytaj();
                    } else setD((x) => (x ? { ...x, propozycje: x.propozycje.filter((y) => klucz(y) !== klucz(g)) } : x));
                  }}
                />
              ))
            ) : (
              <p className="text-[14px] text-ink-2">✓ Brak propozycji.</p>
            )}
          </div>
          <details className="rounded-xl border border-linia bg-white p-4">
            <summary className="cursor-pointer text-[16px] font-bold">Połączone rodziny ({d.rodziny.length})</summary>
            <div className="mt-3 flex flex-col gap-3">
              {d.rodziny.map((g) => (
                <div key={klucz(g)}>
                  <p className="mb-1 text-[13px] font-semibold">{g[0].nazwa}</p>
                  <div className="flex flex-wrap gap-2">
                    {g.map((k) => (
                      <Kafel
                        key={k.id}
                        k={k}
                        dol={
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await wyslij({ akcja: "odlacz", id: k.id });
                              if (r.ok) void wczytaj();
                            }}
                            className="mt-1 block text-[12px] font-semibold text-cena underline"
                          >
                            Odłącz ten kolor
                          </button>
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}
