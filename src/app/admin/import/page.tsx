"use client";

import { useEffect, useState } from "react";
import { SynchronizacjaStanow } from "@/components/SynchronizacjaStanow";
import { NoweZAllegro } from "@/components/NoweZAllegro";
import { LinkiProduktow, type Link } from "@/components/LinkiProduktow";

interface Status { skonfigurowany: boolean; polaczony: boolean; wygaslo?: boolean; bladPolaczenia?: string | null; historiaPolaczenia?: { czas: string; co: string }[] }

export default function AdminImport() {
  const [status, setStatus] = useState<Status | null>(null);
  const [start, setStart] = useState<{ userCode: string; link: string; deviceCode: string } | null>(null);
  const [komunikat, setKomunikat] = useState("");
  const [busy, setBusy] = useState(false);

  const odswiezStatus = async () => {
    try {
      const r = await fetch("/api/admin/allegro");
      const d = await r.json();
      if (d.ok) setStatus({ skonfigurowany: d.skonfigurowany, polaczony: d.polaczony, wygaslo: d.wygaslo, bladPolaczenia: d.bladPolaczenia, historiaPolaczenia: d.historiaPolaczenia });
    } catch { /* ignoruj */ }
  };
  useEffect(() => { void odswiezStatus(); }, []);

  async function polacz() {
    setBusy(true);
    setKomunikat("");
    try {
      const r = await fetch("/api/admin/allegro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ akcja: "start" }),
      });
      const d = await r.json();
      if (!d.ok) { setKomunikat(d.blad || "Nie udało się rozpocząć łączenia."); setBusy(false); return; }
      setStart({ userCode: d.userCode, link: d.link, deviceCode: d.deviceCode });
      setKomunikat("Otwórz link, potwierdź kod, a my sprawdzamy połączenie…");
      // Polling co interval.
      const interval = Math.max(3, Number(d.interval) || 5) * 1000;
      const koniec = Date.now() + (Number(d.wygasa) || 600) * 1000;
      const tik = async () => {
        if (Date.now() > koniec) { setKomunikat("Kod wygasł — spróbuj ponownie."); setBusy(false); return; }
        const rp = await fetch("/api/admin/allegro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ akcja: "poll", deviceCode: d.deviceCode }),
        });
        const dp = await rp.json();
        if (dp.ok) { setKomunikat("Połączono z Allegro ✓"); setStart(null); setBusy(false); void odswiezStatus(); return; }
        if (dp.oczekuje) { setTimeout(() => void tik(), interval); return; }
        setKomunikat(dp.blad || "Nie udało się połączyć."); setBusy(false);
      };
      setTimeout(() => void tik(), interval);
    } catch {
      setKomunikat("Błąd połączenia."); setBusy(false);
    }
  }

  const [linkiNapraw, setLinkiNapraw] = useState<Link[]>([]);
  async function naprawPomieszane() {
    setBusy(true);
    setKomunikat("Rozdzielam pomieszane produkty…");
    try {
      const r = await fetch("/api/admin/allegro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ akcja: "naprawy" }) });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; blad?: string; wyniki?: { ok: boolean; produkt: string; nowyId?: string; juzZrobione?: boolean; blad?: string; linki?: Link[] }[] };
      const w = d.wyniki ?? [];
      const nowe = w.filter((x) => x.ok && !x.juzZrobione).length;
      const zrobione = w.filter((x) => x.juzZrobione).length;
      const bledy = w.filter((x) => !x.ok);
      setLinkiNapraw(w.flatMap((x) => x.linki ?? []));
      setKomunikat(
        d.wyniki
          ? `Rozdzielono: ${nowe}${zrobione ? ` · wcześniej zrobione: ${zrobione}` : ""}${bledy.length ? ` · błędy: ${bledy.map((x) => `${x.produkt}: ${x.blad}`).join("; ")}` : ""}`
          : `Błąd: ${d.blad || "nie udało się"}`,
      );
    } catch {
      setKomunikat("Błąd połączenia (można kliknąć jeszcze raz — powtórka niczego nie psuje).");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-[26px] font-bold tracking-tight">Allegro</h1>
        <p className="text-[14px] text-ink-2">Połączenie sklepu z Allegro: nowe oferty trafiają do sklepu, a stany synchronizują się same codziennie wieczorem.</p>
      </div>

      {!status ? (
        <p className="text-[13px] text-ink-2">Sprawdzanie statusu…</p>
      ) : !status.skonfigurowany ? (
        <div className="rounded-xl border border-[oklch(92%_0.07_85)] bg-[oklch(97%_0.03_85)] p-5 text-[14px] text-ink">
          <p className="font-semibold">Brak konfiguracji Allegro</p>
          <p className="mt-1 text-[13.5px] text-ink-2">
            Dodaj w Vercelu zmienne <code className="rounded bg-szary px-1">ALLEGRO_CLIENT_ID</code> i{" "}
            <code className="rounded bg-szary px-1">ALLEGRO_CLIENT_SECRET</code> (z developer.allegro.pl) oraz uruchom migrację
            <code className="ml-1 rounded bg-szary px-1">supabase/allegro.sql</code>.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {/* Połączenie */}
          <section className="rounded-xl border border-linia bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${status.polaczony ? "bg-[oklch(70%_0.15_150)]" : status.wygaslo ? "bg-[oklch(58%_0.2_25)]" : "bg-linia-2"}`} />
              <h2 className="text-[15px] font-bold">
                {status.polaczony ? "Połączono z Allegro" : status.wygaslo ? "Połączenie z Allegro wygasło" : "Niepołączono"}
              </h2>
            </div>
            {!status.polaczony ? (
              <>
                {status.wygaslo ? (
                  <p className="mb-3 text-[13.5px] text-ink-2">
                    Allegro unieważniło dostęp sklepu (dzieje się tak np. po zmianie hasła, wylogowaniu ze wszystkich urządzeń albo
                    usunięciu aplikacji w „Powiązanych aplikacjach”). Stany się nie synchronizują — połącz ponownie, produkty i
                    powiązania zostają bez zmian.
                    {status.bladPolaczenia ? <span className="mt-1 block break-words text-[12px] text-ink-3">Odpowiedź Allegro: {status.bladPolaczenia}</span> : null}
                  </p>
                ) : null}
                {status.wygaslo && status.historiaPolaczenia?.length ? (
                  <details className="mb-3 text-[12px] text-ink-2">
                    <summary className="cursor-pointer font-semibold">Historia połączenia (ostatnie zdarzenia)</summary>
                    <ul className="mt-1.5 space-y-0.5">
                      {status.historiaPolaczenia.map((h, i) => (
                        <li key={i} className="break-words">
                          <span className="text-ink-3">{new Date(h.czas).toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span> — {h.co}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                <button onClick={polacz} disabled={busy} className="rounded-lg bg-ink px-6 py-2.5 text-[13px] font-semibold tracking-wide text-tlo transition-colors hover:bg-akcent disabled:opacity-60">
                  {busy ? "ŁĄCZENIE…" : status.wygaslo ? "POŁĄCZ PONOWNIE Z ALLEGRO" : "POŁĄCZ Z ALLEGRO"}
                </button>
                {start ? (
                  <div className="mt-4 rounded-lg border border-linia bg-szary/30 p-4 text-[14px]">
                    <p>1. Otwórz: <a href={start.link} target="_blank" rel="noreferrer" className="font-semibold text-akcent underline">{start.link}</a></p>
                    <p className="mt-1">2. Wpisz kod: <span className="rounded bg-white px-2 py-0.5 font-mono text-[16px] font-bold tracking-widest">{start.userCode}</span></p>
                    <p className="mt-1 text-[12.5px] text-ink-2">3. Potwierdź dostęp — reszta zrobi się sama.</p>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <a href="/admin/sprawdz" className="rounded-lg bg-ink px-5 py-2.5 text-[13px] font-semibold text-white no-underline hover:bg-akcent">
                  Do sprawdzenia — nowe oferty i pomieszane produkty →
                </a>
                <button onClick={naprawPomieszane} disabled={busy} className="rounded-lg border border-linia-2 px-5 py-2.5 text-[13px] font-medium text-ink transition-colors hover:border-ink disabled:opacity-60">
                  Napraw pomieszane produkty — kamizelki, sweter, spodnie (jednorazowo)
                </button>
                {linkiNapraw.length ? (
                  <div className="w-full rounded-lg border border-linia bg-szary/30 p-3">
                    <p className="mb-1.5 text-[13px] font-bold">Produkty po naprawie:</p>
                    <LinkiProduktow linki={linkiNapraw} />
                  </div>
                ) : null}
                {/* Po dodaniu uprawnień aplikacji na apps.developer.allegro.pl (np. oceny, profil) trzeba pobrać
                    nowy klucz — bez tego Allegro odpowiada 403. Produkty i powiązania zostają bez zmian. */}
                <details className="w-full" open={!!start}>
                  <summary className="cursor-pointer text-[13px] text-ink-2 hover:text-ink">Połącz ponownie (po zmianie uprawnień aplikacji)</summary>
                  <div className="mt-3">
                    <button onClick={polacz} disabled={busy} className="rounded-lg border border-linia-2 px-5 py-2.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60">
                      {busy && start ? "ŁĄCZENIE…" : "POŁĄCZ PONOWNIE Z ALLEGRO"}
                    </button>
                    {start ? (
                      <div className="mt-3 rounded-lg border border-linia bg-szary/30 p-4 text-[14px]">
                        <p>1. Otwórz: <a href={start.link} target="_blank" rel="noreferrer" className="font-semibold text-akcent underline">{start.link}</a></p>
                        <p className="mt-1">2. Wpisz kod: <span className="rounded bg-white px-2 py-0.5 font-mono text-[16px] font-bold tracking-widest">{start.userCode}</span></p>
                        <p className="mt-1 text-[12.5px] text-ink-2">3. Potwierdź dostęp — reszta zrobi się sama.</p>
                      </div>
                    ) : null}
                  </div>
                </details>
              </div>
            )}
          </section>

          {status.polaczony ? <NoweZAllegro /> : null}
          {status.polaczony ? <SynchronizacjaStanow /> : null}

          {komunikat ? <p className="text-[13.5px] text-ink-2">{komunikat}</p> : null}
        </div>
      )}
    </div>
  );
}
