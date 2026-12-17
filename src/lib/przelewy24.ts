import crypto from "crypto";

// Integracja z Przelewy24 (REST API v1). Bez kluczy sklep działa bez płatności
// online. Wszystkie sekrety pochodzą ze zmiennych środowiskowych.
//
// Wymagane zmienne (panel Przelewy24 → Moje dane / Konfiguracja / API):
//   P24_MERCHANT_ID  – ID sprzedawcy
//   P24_POS_ID       – ID sklepu (zwykle takie samo jak MERCHANT_ID)
//   P24_CRC          – klucz CRC
//   P24_API_KEY      – klucz do API (Secret Id / „klucz do raportów")
//   P24_SANDBOX      – "true" dla środowiska testowego, w innym wypadku produkcja

export interface P24Config {
  merchantId: number;
  posId: number;
  crc: string;
  apiKey: string;
  sandbox: boolean;
}

export interface P24Notyfikacja {
  merchantId: number;
  posId: number;
  sessionId: string;
  amount: number;
  originAmount: number;
  currency: string;
  orderId: number;
  methodId: number;
  statement: string;
  sign: string;
}

export function p24Wlaczony(): boolean {
  return !!(process.env.P24_MERCHANT_ID && process.env.P24_CRC && process.env.P24_API_KEY);
}

export function p24Config(): P24Config | null {
  const merchantId = Number(process.env.P24_MERCHANT_ID);
  const posId = Number(process.env.P24_POS_ID || process.env.P24_MERCHANT_ID);
  const crc = process.env.P24_CRC || "";
  const apiKey = process.env.P24_API_KEY || "";
  if (!merchantId || !posId || !crc || !apiKey) return null;
  const sandbox = String(process.env.P24_SANDBOX || "").toLowerCase() === "true";
  return { merchantId, posId, crc, apiKey, sandbox };
}

function baza(cfg: P24Config): string {
  return cfg.sandbox ? "https://sandbox.przelewy24.pl" : "https://secure.przelewy24.pl";
}

function auth(cfg: P24Config): string {
  return "Basic " + Buffer.from(`${cfg.posId}:${cfg.apiKey}`).toString("base64");
}

// Podpis SHA-384 z JSON-a o ściśle określonej kolejności pól (wymóg P24).
function sha384(obj: Record<string, unknown>): string {
  return crypto.createHash("sha384").update(JSON.stringify(obj)).digest("hex");
}

/** Rejestruje transakcję i zwraca URL do przekierowania klienta. */
export async function p24Rejestruj(p: {
  sessionId: string;
  amount: number; // w groszach
  email: string;
  description: string;
  urlReturn: string;
  urlStatus: string;
  method?: number; // metoda wybrana w sklepie (np. 252 Apple Pay) — P24 otwiera ją od razu
}): Promise<{ ok: boolean; url?: string; blad?: string }> {
  const cfg = p24Config();
  if (!cfg) return { ok: false, blad: "Brak konfiguracji Przelewy24" };

  const sign = sha384({
    sessionId: p.sessionId,
    merchantId: cfg.merchantId,
    amount: p.amount,
    currency: "PLN",
    crc: cfg.crc,
  });

  const body = {
    merchantId: cfg.merchantId,
    posId: cfg.posId,
    sessionId: p.sessionId,
    amount: p.amount,
    currency: "PLN",
    description: p.description,
    email: p.email,
    country: "PL",
    language: "pl",
    urlReturn: p.urlReturn,
    urlStatus: p.urlStatus,
    sign,
    ...(p.method ? { method: p.method } : {}),
  };

  try {
    const res = await fetch(`${baza(cfg)}/api/v1/transaction/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: auth(cfg) },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { token?: string }; error?: unknown; code?: unknown };
    if (!res.ok || !json?.data?.token) {
      const blad = typeof json?.error === "string" ? json.error : JSON.stringify(json?.error ?? json?.code ?? `HTTP ${res.status}`);
      console.error(`[p24] rejestracja nieudana${p.method ? ` (metoda ${p.method})` : ""}: ${blad}`);
      // Wybrana metoda odrzucona (np. chwilowo niedostępna) → zwykła strona P24 z wyborem metody.
      if (p.method) return p24Rejestruj({ ...p, method: undefined });
      return { ok: false, blad: `Przelewy24: ${blad}` };
    }
    return { ok: true, url: `${baza(cfg)}/trnRequest/${json.data.token}` };
  } catch (e) {
    const blad = e instanceof Error ? e.message : "błąd sieci";
    console.error(`[p24] wyjątek rejestracji: ${blad}`);
    return { ok: false, blad };
  }
}

/** Potwierdza transakcję po otrzymaniu powiadomienia (krok obowiązkowy). */
export async function p24Weryfikuj(p: { sessionId: string; orderId: number; amount: number }): Promise<boolean> {
  const cfg = p24Config();
  if (!cfg) return false;

  const sign = sha384({
    sessionId: p.sessionId,
    orderId: p.orderId,
    amount: p.amount,
    currency: "PLN",
    crc: cfg.crc,
  });

  try {
    const res = await fetch(`${baza(cfg)}/api/v1/transaction/verify`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: auth(cfg) },
      body: JSON.stringify({
        merchantId: cfg.merchantId,
        posId: cfg.posId,
        sessionId: p.sessionId,
        amount: p.amount,
        currency: "PLN",
        orderId: p.orderId,
        sign,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { status?: string } };
    return res.ok && json?.data?.status === "success";
  } catch (e) {
    console.error(`[p24] wyjątek weryfikacji: ${e instanceof Error ? e.message : ""}`);
    return false;
  }
}

/** Weryfikuje podpis przychodzącego powiadomienia (urlStatus). */
export function p24PodpisNotyfikacjiOk(n: P24Notyfikacja): boolean {
  const cfg = p24Config();
  if (!cfg) return false;
  const oczekiwany = sha384({
    merchantId: n.merchantId,
    posId: n.posId,
    sessionId: n.sessionId,
    amount: n.amount,
    originAmount: n.originAmount,
    currency: n.currency,
    orderId: n.orderId,
    methodId: n.methodId,
    statement: n.statement,
    crc: cfg.crc,
  });
  // Powiadomienie musi dotyczyć NASZEGO sklepu i mieć poprawny podpis (porównanie stałoczasowe).
  if (Number(n.merchantId) !== cfg.merchantId || Number(n.posId) !== cfg.posId) return false;
  const a = Buffer.from(oczekiwany);
  const b = Buffer.from(String(n.sign ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export type MetodaP24 = { id: number; nazwa: string; grupa: string; aktywna: boolean; mobilna: boolean };

/** Metody płatności aktywne na koncie P24 dla danej kwoty (tylko odczyt — nie tworzy transakcji). */
export async function metodyPlatnosci(kwotaGr = 5000): Promise<{ ok: boolean; metody?: MetodaP24[]; blad?: string; sandbox?: boolean }> {
  const cfg = p24Config();
  if (!cfg) return { ok: false, blad: "Brak konfiguracji Przelewy24." };
  try {
    const res = await fetch(`${baza(cfg)}/api/v1/payment/methods/pl?amount=${kwotaGr}&currency=PLN`, {
      headers: { Authorization: auth(cfg) },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, blad: `P24 ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`, sandbox: cfg.sandbox };
    const j = (await res.json()) as { data?: { id: number; name: string; group?: string; status?: boolean; mobile?: boolean }[] };
    return {
      ok: true,
      sandbox: cfg.sandbox,
      metody: (j.data ?? []).map((m) => ({ id: m.id, nazwa: m.name, grupa: m.group ?? "", aktywna: m.status !== false, mobilna: !!m.mobile })),
    };
  } catch (e) {
    return { ok: false, blad: e instanceof Error ? e.message : "błąd", sandbox: cfg.sandbox };
  }
}
