"use client";

import { useEffect, useState } from "react";

type Pytanie = { id: string; nazwa: string; kolor: string | null; naZdjeciu: string | null; zgodnosc: number; zdjecia: string[]; cena: number; rozmiary: string[]; oferty: { oferta: string; rozmiar: string | null }[] };

const KOLORY = ["czarny", "szary", "szary (grafitowy)", "biały", "biały (ecru)", "beżowy", "brązowy", "czerwony", "czerwony (bordowy)", "różowy", "fioletowy", "niebieski", "niebieski (granatowy)", "niebieski (błękitny)", "turkusowy", "zielony", "zielony (khaki)", "żółty", "pomarańczowy", "wielokolorowy"];
const mini = (u: string) => u.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s360/");
const propozycja = (k: string | null) => (k === "granatowy" ? "niebieski (granatowy)" : k === "khaki" ? "zielony (khaki)" : k === "bordowy" ? "czerwony (bordowy)" : k);

async function wyslij(body: Record<string, unknown>) {
  try {
    const r = await fetch("/api/admin/kolory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string; ids?: string[]; pytania?: number };
  } catch {
    return { ok: false, blad: "Brak połączenia." };
  }
}

function Karta({ q, onGotowe }: { q: Pytanie; onGotowe: () => void }) {
  const [inny, setInny] = useState("");
  const [busy, setBusy] = useState(false);
  const [blad, setBlad] = useState("");
  const sugestia = propozycja(q.naZdjeciu);
  async function akcja(body: Record<string, unknown>) {
    setBusy(true);
    const d = await wyslij(body);
    setBusy(false);
    if (d.ok) onGotowe();
    else setBlad(d.blad || "Nie udało się.");
  }
  return (
    <div className="rounded-xl border border-linia bg-white p-4">
      <div className="mb-2 flex flex-wrap gap-2">
        {q.zdjecia.map((z) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={z} src={mini(z)} alt="" className="h-[170px] rounded border border-linia bg-white object-contain" loading="lazy" />
        ))}
      </div>
      <a href={`/produkty/${q.id}`} target="_blank" rel="noreferrer" className="text-[14px] font-bold underline">
        {q.nazwa} ↗
      </a>
      <p className="mt-0.5 text-[13px] text-ink-2">
        {q.cena} zł · rozm. {q.rozmiary.join(", ") || "—"}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
        {q.oferty.length ? (
          q.oferty.map((o) => (
            <a key={o.oferta} href={`https://allegro.pl/oferta/${o.oferta}`} target="_blank" rel="noreferrer" className="font-semibold text-akcent underline">
              Oferta na Allegro{o.rozmiar ? ` (rozm. ${o.rozmiar})` : ""} ↗
            </a>
          ))
        ) : (
          <span className="text-ink-2">brak powiązanej oferty Allegro</span>
        )}
      </p>
      <p className="mt-1 text-[14px]">
        W opisie: <strong>{q.kolor ?? "—"}</strong> · na zdjęciu wygląda na: <strong>{q.naZdjeciu ?? "?"}</strong>{" "}
        <span className="text-[12px] text-ink-2">(zgodność {q.zgodnosc}%)</span>
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => akcja({ akcja: "dobry", id: q.id, kolor: q.kolor })} className="rounded-lg border-[1.5px] border-ink px-3 py-2 text-[13px] font-bold disabled:opacity-50">
          Kolor dobry: {q.kolor}
        </button>
        {sugestia && sugestia !== q.kolor ? (
          <button type="button" disabled={busy} onClick={() => akcja({ akcja: "zmien", id: q.id, kolor: sugestia })} className="rounded-lg bg-ink px-3 py-2 text-[13px] font-bold text-white disabled:opacity-50">
            Zmień na: {sugestia}
          </button>
        ) : null}
        <select value={inny} onChange={(e) => setInny(e.target.value)} className="rounded-lg border border-linia-2 px-2 py-2 text-[13px]">
          <option value="">inny kolor…</option>
          {KOLORY.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        {inny ? (
          <button type="button" disabled={busy} onClick={() => akcja({ akcja: "zmien", id: q.id, kolor: inny })} className="rounded-lg bg-ink px-3 py-2 text-[13px] font-bold text-white disabled:opacity-50">
            Zmień na: {inny}
          </button>
        ) : null}
        {blad ? <span className="text-[13px] font-semibold text-cena">{blad}</span> : null}
      </div>
    </div>
  );
}

export default function Kolory() {
  const [pytania, setPytania] = useState<Pytanie[] | null>(null);
  const [postep, setPostep] = useState("");
  const wczytaj = () =>
    fetch("/api/admin/kolory")
      .then((r) => r.json())
      .then((x) => setPytania(x.ok ? x.pytania : []))
      .catch(() => setPytania([]));
  useEffect(() => {
    void wczytaj();
  }, []);
  async function sprawdzWszystkie() {
    const l = await wyslij({ akcja: "lista" });
    const ids = l.ids ?? [];
    for (let i = 0; i < ids.length; i += 20) {
      setPostep(`Sprawdzam zdjęcia… ${Math.min(i + 20, ids.length)} / ${ids.length}`);
      await wyslij({ akcja: "sprawdz", ids: ids.slice(i, i + 20) });
    }
    setPostep("✓ Sprawdzone.");
    void wczytaj();
  }
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight">Kolory</h1>
      <p className="mb-4 max-w-3xl text-[14px] text-ink-2">
        Sklep porównuje kolor z opisu produktu z kolorem na zdjęciu. Tam, gdzie się nie zgadzają, pyta tutaj — sam niczego nie zmienia (rozpoznawanie koloru ze zdjęcia
        bywa mylne, np. szałwiowa zieleń wygląda na szarą). Zmieniony kolor zostaje na stałe; „Kolor dobry” — produkt nie wraca, dopóki kolor się nie zmieni. Nowe produkty z
        Allegro są sprawdzane same.
      </p>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!!postep && !postep.startsWith("✓")} onClick={sprawdzWszystkie} className="rounded-lg border-[1.5px] border-ink px-3 py-2 text-[13px] font-bold disabled:opacity-50">
          Sprawdź wszystkie produkty
        </button>
        {postep ? <span className="text-[13px] font-semibold text-ink-2">{postep}</span> : null}
      </div>
      {!pytania ? <p className="text-ink-2">Wczytywanie…</p> : null}
      {pytania ? (
        <>
          <h2 className="mb-3 text-[18px] font-bold">Do sprawdzenia ({pytania.length})</h2>
          <div className="flex flex-col gap-3">
            {pytania.length ? (
              pytania.map((q) => <Karta key={q.id} q={q} onGotowe={() => setPytania((x) => (x ?? []).filter((y) => y.id !== q.id))} />)
            ) : (
              <p className="text-[14px] text-ink-2">✓ Kolory zgadzają się ze zdjęciami.</p>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
