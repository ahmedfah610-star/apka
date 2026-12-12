"use client";

import { useEffect, useState } from "react";

type Prod = { id: string; nazwa: string; kolor: string | null; cena: number; rozmiary: string[]; zdjecie: string | null; ukryty?: boolean };
type Oferta = { oferta: string; nazwa: string; rozmiar: string | null; cena: number | null; zdjecia: string[]; kandydaci: Prod[]; powod: string; czas: string };
type Pomieszany = Prod & { zdjecia: string[]; grupy: { rozmiary: string[]; zdjecie: string }[]; przeglad?: boolean };

const mini = (u: string | null | undefined) => (u ? u.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s180/") : "");

async function wyslij(body: Record<string, unknown>): Promise<{ ok?: boolean; blad?: string; produkt?: string; nowyId?: string }> {
  try {
    const r = await fetch("/api/admin/sprawdz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string };
  } catch {
    return { ok: false, blad: "Brak połączenia." };
  }
}

function Zdj({ u, h = 96 }: { u: string | null | undefined; h?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return u ? <img src={mini(u)} alt="" style={{ height: h }} className="rounded-md border border-linia bg-white object-contain" loading="lazy" /> : null;
}

function KartaOferty({ o, onGotowe }: { o: Oferta; onGotowe: () => void }) {
  const [busy, setBusy] = useState(false);
  const [blad, setBlad] = useState("");
  async function decyzja(body: Record<string, unknown>) {
    setBusy(true);
    setBlad("");
    const d = await wyslij(body);
    setBusy(false);
    if (d.ok) onGotowe();
    else setBlad(d.blad || "Nie udało się.");
  }
  return (
    <div className="rounded-xl border border-linia bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[14.5px] font-bold">
          {o.nazwa} {o.rozmiar ? <span className="ml-1 rounded bg-szary px-1.5 py-0.5 text-[12px]">rozm. {o.rozmiar}</span> : null}
          {o.cena ? <span className="ml-2 text-[13px] font-normal text-ink-2">{o.cena} zł</span> : null}
        </p>
        <a href={`https://allegro.pl/oferta/${o.oferta}`} target="_blank" rel="noreferrer" className="text-[12.5px] text-akcent underline">
          Oferta na Allegro ↗
        </a>
      </div>
      <p className="mb-2 text-[12.5px] text-ink-2">{o.powod}</p>
      <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-2">Nowa oferta</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {o.zdjecia.map((z) => (
          <Zdj key={z} u={z} />
        ))}
      </div>
      <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-2">Czy to ten sam produkt co…</p>
      <div className="flex flex-col gap-2">
        {o.kandydaci.map((k) => (
          <div key={k.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-linia p-2">
            <Zdj u={k.zdjecie} h={72} />
            <div className="min-w-0 flex-1 text-[13px]">
              <a href={`/produkty/${k.id}`} target="_blank" rel="noreferrer" className="font-semibold text-ink underline-offset-2 hover:underline">
                {k.nazwa}
              </a>
              <p className="text-ink-2">
                {k.kolor ?? "—"} · {k.cena} zł · rozm. {k.rozmiary.join(", ") || "—"}
                {k.ukryty ? " · ukryty" : ""}
              </p>
            </div>
            <button type="button" disabled={busy} onClick={() => decyzja({ akcja: "ten-sam", oferta: o.oferta, produkt: k.id })} className="rounded-lg bg-ink px-3 py-2 text-[13px] font-bold text-white disabled:opacity-50">
              To ten sam produkt
            </button>
          </div>
        ))}
        {!o.kandydaci.length ? <p className="text-[13px] text-ink-2">Brak podobnych produktów w sklepie.</p> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => decyzja({ akcja: "inny", oferta: o.oferta })} className="rounded-lg border-[1.5px] border-ink px-3 py-2 text-[13px] font-bold disabled:opacity-50">
          To inny produkt — dodaj osobno
        </button>
        {blad ? <span className="text-[13px] font-semibold text-cena">{blad}</span> : null}
      </div>
    </div>
  );
}

type Podglad = { grupy: { kolor: string | null; rozmiary: string[]; oferty: string[]; zdjecia: string[] }[]; glowna: number; bezOferty: string[] };

function KartaPomieszanego({ p, onGotowe }: { p: Pomieszany; onGotowe: () => void }) {
  const [rozdziel, setRozdziel] = useState(false);
  const [podglad, setPodglad] = useState<Podglad | null>(null);
  const [rozmiary, setRozmiary] = useState<string[]>([]);
  const [zdjecia, setZdjecia] = useState<string[]>([]);
  const [nazwa, setNazwa] = useState(p.nazwa);
  const [kolor, setKolor] = useState(p.kolor ?? "");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const przelacz = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const wszystkieZdj = [...new Set([...p.grupy.map((g) => g.zdjecie), ...p.zdjecia])];

  async function wykonaj(body: Record<string, unknown>) {
    setBusy(true);
    setInfo("");
    const d = await wyslij(body);
    setBusy(false);
    if (d.ok) onGotowe();
    else setInfo(d.blad || "Nie udało się.");
  }
  return (
    <div className="rounded-xl border border-linia bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={`/produkty/${p.id}`} target="_blank" rel="noreferrer" className="text-[14.5px] font-bold text-ink hover:underline">
          {p.nazwa} ↗
        </a>
        <span className="text-[12.5px] text-ink-2">
          {p.kolor ?? "—"} · {p.cena} zł · {p.id}
        </span>
      </div>
      <p className="mb-2 text-[12.5px] text-ink-2">
        {p.przeglad ? (
          <strong className="text-cena">Przegląd zdjęć: pod tym produktem są różne rzeczy. </strong>
        ) : null}
        {p.grupy.length >= 2 ? "Zdjęcia w opisach rozmiarów są zupełnie różne:" : `Rozmiary: ${p.rozmiary.join(", ")} — galeria:`}
      </p>
      {p.grupy.length < 2 ? (
        <div className="flex flex-wrap gap-1.5">
          {p.zdjecia.slice(0, 12).map((z) => (
            <Zdj key={z} u={z} h={80} />
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {(p.grupy.length >= 2 ? p.grupy : []).map((g) => (
          <div key={g.rozmiary.join(",")} className="text-center text-[12.5px]">
            <Zdj u={g.zdjecie} h={110} />
            <p className="mt-0.5 font-semibold">rozm. {g.rozmiary.join(", ")}</p>
          </div>
        ))}
      </div>
      {!rozdziel ? (
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => wykonaj({ akcja: "ok", produkt: p.id })} className="rounded-lg border-[1.5px] border-ink px-3 py-2 text-[13px] font-bold disabled:opacity-50">
            To jedna rzecz — OK
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setInfo("Pobieram oferty z Allegro…");
              const d = (await wyslij({ akcja: "podzial-podglad", produkt: p.id })) as { ok?: boolean; blad?: string } & Partial<Podglad>;
              setBusy(false);
              if (d.ok && d.grupy) {
                setPodglad({ grupy: d.grupy, glowna: d.glowna ?? 0, bezOferty: d.bezOferty ?? [] });
                setInfo("");
              } else setInfo(d.blad || "Nie udało się pobrać ofert.");
            }}
            className="rounded-lg bg-ink px-3 py-2 text-[13px] font-bold text-white disabled:opacity-50"
          >
            Rozdziel według Allegro
          </button>
          <button type="button" onClick={() => setRozdziel(true)} className="rounded-lg border border-linia-2 px-3 py-2 text-[13px] font-semibold">
            Rozdziel ręcznie…
          </button>
          {info && !podglad ? <span className="self-center text-[13px] font-semibold text-ink-2">{info}</span> : null}
        </div>
      ) : null}
      {podglad && !rozdziel ? (
        <div className="mt-3 space-y-2 rounded-lg bg-szary/40 p-3 text-[13.5px]">
          <p className="font-semibold">
            {podglad.grupy.length > 1
              ? `Allegro: ${podglad.grupy.length} różne rzeczy — każda będzie osobnym produktem ze swoimi zdjęciami i opisem z Allegro:`
              : "Allegro: wszystkie oferty to ta sama rzecz — zatwierdzenie tylko wgra aktualne opisy z Allegro."}
          </p>
          {podglad.grupy.map((g, i) => (
            <div key={g.oferty.join(",")} className="flex flex-wrap items-center gap-3 rounded-lg border border-linia bg-white p-2">
              <div className="flex gap-1">
                {g.zdjecia.slice(0, 4).map((z) => (
                  <Zdj key={z} u={z} h={72} />
                ))}
              </div>
              <div className="text-[13px]">
                <p className="font-bold">
                  {i === podglad.glowna ? "Zostaje w tym produkcie" : "Nowy produkt"} · kolor: {g.kolor ?? "—"}
                </p>
                <p className="text-ink-2">
                  rozm. {g.rozmiary.join(", ") || "—"} · {g.oferty.length} {g.oferty.length === 1 ? "oferta" : "oferty"}
                </p>
              </div>
            </div>
          ))}
          {podglad.bezOferty.length ? <p className="text-[12.5px] text-ink-2">Rozmiary bez oferty na Allegro ({podglad.bezOferty.join(", ")}) zostają w tym produkcie.</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={() => wykonaj({ akcja: "podzial", produkt: p.id })} className="rounded-lg bg-ink px-4 py-2 font-bold text-white disabled:opacity-50">
              {busy ? "Dzielę i pobieram opisy…" : podglad.grupy.length > 1 ? "Zatwierdź podział" : "Wgraj opisy z Allegro"}
            </button>
            <button type="button" onClick={() => setPodglad(null)} className="text-ink-2 underline">
              Anuluj
            </button>
            {info ? <span className="font-semibold text-cena">{info}</span> : null}
          </div>
        </div>
      ) : null}
      {rozdziel ? (
        <div className="mt-3 space-y-3 rounded-lg bg-szary/40 p-3 text-[13.5px]">
          <div>
            <p className="mb-1 font-semibold">1. Które rozmiary to INNA rzecz (przejdą do nowego produktu)?</p>
            <div className="flex flex-wrap gap-2">
              {p.rozmiary.map((r) => (
                <label key={r} className={`cursor-pointer rounded-md border px-2.5 py-1 font-bold ${rozmiary.includes(r) ? "border-ink bg-ink text-white" : "border-linia-2 bg-white"}`}>
                  <input type="checkbox" className="hidden" checked={rozmiary.includes(r)} onChange={() => setRozmiary(przelacz(rozmiary, r))} />
                  {r}
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1 font-semibold">2. Zdjęcia nowego produktu (zaznacz, przejdą z tego produktu):</p>
            <div className="flex flex-wrap gap-2">
              {wszystkieZdj.map((z) => (
                <label key={z} className={`cursor-pointer rounded-md border-2 p-0.5 ${zdjecia.includes(z) ? "border-ink" : "border-transparent"}`}>
                  <input type="checkbox" className="hidden" checked={zdjecia.includes(z)} onChange={() => setZdjecia(przelacz(zdjecia, z))} />
                  <Zdj u={z} h={80} />
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <label>
              3. Nazwa nowego produktu
              <input value={nazwa} onChange={(e) => setNazwa(e.target.value)} className="mt-1 block w-full rounded-lg border border-linia-2 px-3 py-2" />
            </label>
            <label>
              Kolor
              <input value={kolor} onChange={(e) => setKolor(e.target.value)} className="mt-1 block w-full rounded-lg border border-linia-2 px-3 py-2" />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || !rozmiary.length || !zdjecia.length || !nazwa.trim()}
              onClick={() => wykonaj({ akcja: "odlacz", produkt: p.id, rozmiary, zdjecia, nazwa, kolor })}
              className="rounded-lg bg-ink px-4 py-2 font-bold text-white disabled:opacity-40"
            >
              Rozdziel
            </button>
            <button type="button" onClick={() => setRozdziel(false)} className="text-ink-2 underline">
              Anuluj
            </button>
            {info ? <span className="font-semibold text-cena">{info}</span> : null}
          </div>
          <p className="text-[12px] text-ink-2">Oferty Allegro tych rozmiarów zostaną przepięte do nowego produktu — stany dalej synchronizują się same, a import ich nie sklei z powrotem.</p>
        </div>
      ) : null}
    </div>
  );
}

export default function DoSprawdzenia() {
  const [d, setD] = useState<{ oferty: Oferta[]; pomieszane: Pomieszany[] } | null>(null);
  const [blad, setBlad] = useState("");
  useEffect(() => {
    fetch("/api/admin/sprawdz")
      .then((r) => r.json())
      .then((x) => (x.ok ? setD(x) : setBlad(x.blad || "Nie udało się wczytać.")))
      .catch(() => setBlad("Nie udało się wczytać."));
  }, []);
  const usunOferte = (id: string) => setD((p) => (p ? { ...p, oferty: p.oferty.filter((o) => o.oferta !== id) } : p));
  const usunProdukt = (id: string) => setD((p) => (p ? { ...p, pomieszane: p.pomieszane.filter((x) => x.id !== id) } : p));

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight">Do sprawdzenia</h1>
      <p className="mb-5 max-w-3xl text-[14px] text-ink-2">
        Sklep dołącza nową ofertę z Allegro do istniejącego produktu sam tylko wtedy, gdy oprócz tytułu, koloru i ceny ma z nim wspólne zdjęcie. Pozostałe czekają tutaj — jedno
        kliknięcie decyduje. Decyzje są zapamiętane: synchronizacja o 21:00 ani import z Allegro ich nie cofną.
      </p>
      {blad ? <p className="text-cena">{blad}</p> : null}
      {!d && !blad ? <p className="text-ink-2">Wczytywanie…</p> : null}
      {d ? (
        <>
          <h2 className="mb-3 text-[18px] font-bold">Nowe oferty z Allegro ({d.oferty.length})</h2>
          <div className="mb-8 flex flex-col gap-3">
            {d.oferty.length ? d.oferty.map((o) => <KartaOferty key={o.oferta} o={o} onGotowe={() => usunOferte(o.oferta)} />) : <p className="text-[14px] text-ink-2">✓ Nic do sprawdzenia.</p>}
          </div>
          <h2 className="mb-1 text-[18px] font-bold">Możliwie pomieszane produkty ({d.pomieszane.length})</h2>
          <p className="mb-3 text-[13px] text-ink-2">
            Rozmiary tego samego produktu mają w opisach zupełnie różne zdjęcia. Często to po prostu osobne zdjęcia każdego rozmiaru (wtedy „OK”), ale bywa, że to różne rzeczy pod jednym
            produktem (wtedy „Rozdziel”).
          </p>
          <div className="flex flex-col gap-3">
            {d.pomieszane.length ? d.pomieszane.map((p) => <KartaPomieszanego key={p.id} p={p} onGotowe={() => usunProdukt(p.id)} />) : <p className="text-[14px] text-ink-2">✓ Nic do sprawdzenia.</p>}
          </div>
        </>
      ) : null}
    </div>
  );
}
