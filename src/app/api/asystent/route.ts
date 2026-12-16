import Anthropic from "@anthropic-ai/sdk";
import { katalogWidoczny } from "@/lib/produktyDb";
import { pobierzDostawe } from "@/lib/dostawaDb";
import { promocjaPrzyProduktach } from "@/lib/promocja";
import { szacowanaDostawa } from "@/lib/dostawaTermin";
import { ipZadania, wLimicie } from "@/lib/rateLimit";
import { ZASADY, faqTekst, wiedzaBiezaca } from "@/lib/asystent/wiedza";
import { NARZEDZIA, wykonaj, type KartaCzatu, type Promo } from "@/lib/asystent/narzedzia";
import { LIMITY, ODPOWIEDZ_POZA_TEMATEM, liczbaPytan, obceKwoty, oczyscHistorie, odpowiedzKoncowa, znaczniki } from "@/lib/asystent/bezpieczenstwo";
import { UUID, ustawieniaDoradcy, wDziennymLimicie, zapiszTure, type Zuzycie } from "@/lib/asystent/magazyn";
import { kosztDostawy } from "@/lib/dostawa";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = process.env.ASYSTENT_MODEL?.trim() || "claude-haiku-5-5";

// Tylko strony sklepu mogą rozmawiać z doradcą (nie inne serwisy ani skrypty z zewnątrz).
function dozwolonePochodzenie(req: Request): boolean {
  const o = req.headers.get("origin") || req.headers.get("referer") || "";
  try {
    const h = new URL(o).hostname;
    return h === "bobas-shopping.pl" || h === "www.bobas-shopping.pl" || h === "localhost" || h.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

/** Dla przeglądarki: czy doradca jest włączony i dla jakiej części odwiedzających (test A/B). */
export async function GET() {
  const u = await ustawieniaDoradcy();
  const dziala = u.wlaczony && !!process.env.ANTHROPIC_API_KEY;
  return Response.json({ wlaczony: dziala, procent: dziala ? u.procent : 0 }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
}

const odmowaJson = (blad: string, status: number) => Response.json({ ok: false, blad }, { status });

export async function POST(req: Request) {
  const u = await ustawieniaDoradcy();
  if (!u.wlaczony) return odmowaJson("Doradca jest chwilowo wyłączony.", 503);
  if (!process.env.ANTHROPIC_API_KEY) return odmowaJson("Doradca nie jest jeszcze skonfigurowany.", 503);
  if (!dozwolonePochodzenie(req)) return odmowaJson("Brak dostępu.", 403);

  const ip = ipZadania(req);
  if (!wLimicie(`asystent:${ip}`, LIMITY.naIpNa10Min, 10 * 60_000) || !wLimicie(`asystent-dzien:${ip}`, LIMITY.naIpNaDzien, 24 * 3600_000)) {
    return odmowaJson("Za dużo pytań naraz — odczekaj chwilę i spróbuj ponownie.", 429);
  }

  const surowe = await req.text().catch(() => "");
  if (surowe.length > LIMITY.bajtowZadania) return odmowaJson("Za długa wiadomość.", 413);
  let body: { id?: unknown; historia?: unknown; urzadzenie?: unknown; strona?: unknown; grupa?: unknown };
  try {
    body = JSON.parse(surowe);
  } catch {
    return odmowaJson("Zły format.", 400);
  }
  const id = typeof body.id === "string" && UUID.test(body.id) ? body.id : null;
  const historia = oczyscHistorie(body.historia);
  if (!id || !historia) return odmowaJson("Napisz pytanie.", 400);
  if (liczbaPytan(body.historia) > LIMITY.pytanWRozmowie) return odmowaJson("Ta rozmowa jest już bardzo długa — zacznij nową (przycisk ↺ u góry okna).", 429);
  if (!(await wDziennymLimicie(LIMITY.dziennieWSklepie))) return odmowaJson("Doradca ma dziś przerwę — skontaktuj się bezpośrednio ze sprzedawcą (przycisk „Zapytaj sprzedawcę” na dole okna).", 503);

  const urzadzenie = body.urzadzenie === "telefon" ? "telefon" : "komputer";
  const strona = typeof body.strona === "string" ? body.strona.slice(0, 200) : "";
  const grupa = body.grupa === "z" ? "z" : "wymuszona";

  const [katalog, ustawienia] = await Promise.all([katalogWidoczny(), pobierzDostawe()]);
  const p = promocjaPrzyProduktach();
  const promo: Promo = p && p.automatyczny && p.minKoszyk === 0 ? { kod: p.kod, procent: p.procent } : null;
  const dzis = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const kwotyDostaw = ustawienia.metody.map((m) => kosztDostawy(m, 0, ustawienia.darmowaOd)).concat([ustawienia.darmowaOd]);

  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: ZASADY + faqTekst(ustawienia), cache_control: { type: "ephemeral" } },
    {
      type: "text",
      text: wiedzaBiezaca({ ustawienia, promocja: promo, terminDostawy: szacowanaDostawa().tekst, dzis, wskazowki: u.wskazowki }) +
        `\n- Klient pisze z: ${urzadzenie}; jest na stronie sklepu: ${strona || "/"}.`,
    },
  ];
  const opisKarty = (k: string) => {
    const [pid, rozm] = k.split("|");
    const pr = katalog.find((x) => x.id === pid);
    return pr ? `[${pid}] ${pr.nazwa}${pr.kolor ? `, ${pr.kolor}` : ""}, ${pr.cena} zł${rozm ? `, rozm. ${rozm}` : ""}` : null;
  };
  const messages: Anthropic.MessageParam[] = historia.map((w) => {
    const karty = (w.karty ?? []).map(opisKarty).filter(Boolean);
    return { role: w.rola === "klient" ? "user" : "assistant", content: karty.length ? `${w.tekst}\n\n(Pokazane karty: ${karty.join("; ")})` : w.tekst };
  });

  const klient = new Anthropic();
  const enc = new TextEncoder();

  const strumien = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const wyslij = (o: object) => {
        try {
          ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
        } catch {
          /* klient zamknął okno — dokończymy zapis rozmowy */
        }
      };
      let odpowiedz = "";
      const odrzucone: string[] = []; // tekst sprzed wyszukiwania (zapas, gdy po wynikach model nic nie napisze)
      const karty: KartaCzatu[] = [];
      const bezWynikow: string[] = [];
      const ceny: number[] = [...kwotyDostaw];
      const zuzycie: Zuzycie = { we: 0, wy: 0, zapisCache: 0, odczytCache: 0 };
      let blad = false;
      let odmowa = false;
      try {
        for (let i = 0; i < LIMITY.iteracjiNarzedzi; i++) {
          const ostatnia = i === LIMITY.iteracjiNarzedzi - 1;
          const s = klient.messages.stream(
            {
              model: MODEL,
              max_tokens: LIMITY.maxTokens,
              system,
              tools: NARZEDZIA,
              ...(ostatnia ? { tool_choice: { type: "none" as const } } : {}),
              output_config: { effort: "low" },
              messages,
            },
            { signal: req.signal },
          );
          // Krótki tekst przed wywołaniem narzędzi zwykle powtarza się po wyszukiwaniu — trzymamy go,
          // dopóki nie wiadomo, czy to odpowiedź, czy wstęp do szukania (dłuższy płynie od razu).
          let bufor = "";
          let plynie = false;
          s.on("text", (d) => {
            if (plynie) {
              odpowiedz += d;
              wyslij({ t: "tekst", d });
              return;
            }
            bufor += d;
            if (bufor.length > 280) {
              plynie = true;
              odpowiedz += bufor;
              wyslij({ t: "tekst", d: bufor });
            }
          });
          const m = await s.finalMessage();
          // Wstęp przed WYSZUKIWANIEM odrzucamy (powtarza się po wynikach); tekst przed samym
          // pokazaniem kart to zwykle właściwa odpowiedź (np. „wybierz 74”) — ten zostaje.
          const szuka = m.content.some((b) => b.type === "tool_use" && b.name !== "pokaz_produkty");
          if (!plynie && bufor && !(m.stop_reason === "tool_use" && szuka) && m.stop_reason !== "refusal") {
            odpowiedz += bufor;
            wyslij({ t: "tekst", d: bufor });
          } else if (!plynie && bufor && m.stop_reason === "tool_use" && szuka) {
            odrzucone.push(bufor);
          }
          zuzycie.we += m.usage.input_tokens ?? 0;
          zuzycie.wy += m.usage.output_tokens ?? 0;
          zuzycie.zapisCache += m.usage.cache_creation_input_tokens ?? 0;
          zuzycie.odczytCache += m.usage.cache_read_input_tokens ?? 0;

          if (m.stop_reason === "refusal") {
            odmowa = true;
            const t = `${odpowiedz ? "\n\n" : ""}${ODPOWIEDZ_POZA_TEMATEM} — w czym mogę pomóc przy wyborze ubranek?`;
            odpowiedz += t;
            wyslij({ t: "tekst", d: t });
            break;
          }
          const narzedzia = m.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
          if (m.stop_reason !== "tool_use" || !narzedzia.length) break;
          if (m.stop_reason === "tool_use" && odpowiedz && !/\s$/.test(odpowiedz)) {
            odpowiedz += "\n\n";
            wyslij({ t: "tekst", d: "\n\n" });
          }
          messages.push({ role: "assistant", content: m.content });
          wyslij({ t: "szukam" });
          const wyniki: Anthropic.ToolResultBlockParam[] = narzedzia.map((n) => {
            const w = wykonaj(n.name, n.input, katalog, promo);
            if (w.bezWynikow) bezWynikow.push(w.bezWynikow);
            if (w.ceny) ceny.push(...w.ceny);
            if (w.karty?.length) {
              const nowe = w.karty.filter((k) => !karty.some((x) => x.id === k.id));
              karty.push(...nowe);
              if (nowe.length) wyslij({ t: "produkty", karty: nowe });
            }
            return { type: "tool_result", tool_use_id: n.id, content: w.tresc, ...(w.blad ? { is_error: true } : {}) };
          });
          messages.push({ role: "user", content: wyniki });
        }
        // Model nic nie dopisał po wynikach → odpowiedzią jest tekst sprzed wyszukiwania (albo prośba o szczegóły).
        const koniec = odpowiedzKoncowa(odpowiedz, odrzucone, karty.length > 0);
        odpowiedz = koniec.tekst;
        if (koniec.doWyslania) wyslij({ t: "tekst", d: koniec.doWyslania });
      } catch (e) {
        blad = true;
        if (!req.signal.aborted) {
          console.error("[asystent]", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
          const t =
            e instanceof Anthropic.RateLimitError
              ? "Mam teraz dużo pytań — spróbuj za chwilę."
              : "Coś poszło nie tak po mojej stronie. Spróbuj jeszcze raz albo skontaktuj się bezpośrednio ze sprzedawcą.";
          wyslij({ t: "blad", d: t });
          odpowiedz += `\n[błąd: ${t}]`;
        }
      }
      const pytanie = historia[historia.length - 1].tekst;
      await zapiszTure({
        id,
        historia,
        odpowiedz,
        karty: karty.map((k) => `${k.id}${k.rozmiar ? `|${k.rozmiar}` : ""}`),
        znaczniki: znaczniki({ pytanie, odpowiedz, bezWynikow, obce: obceKwoty(odpowiedz, ceny), blad, odmowa }),
        zuzycie,
        urzadzenie,
        strona,
        grupa,
      });
      try {
        wyslij({ t: "koniec" });
        ctrl.close();
      } catch {
        /* klient zamknął połączenie */
      }
    },
  });

  return new Response(strumien, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
