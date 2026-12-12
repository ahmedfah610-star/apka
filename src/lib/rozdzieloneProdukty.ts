/* eslint-disable @typescript-eslint/no-explicit-any */

// Produkty rozdzielone ręcznie lub naprawą (lib/rozdzielanie) — scalanie przy imporcie z Allegro
// ich nie przebudowuje. Osobny moduł bez zależności (używa go też lib/allegroImport).
export const KLUCZ_ROZDZIELONYCH = "rozdzielone_produkty";

export async function rozdzieloneId(sb: any): Promise<Set<string>> {
  const { data } = await sb.from("ustawienia").select("wartosc").eq("klucz", KLUCZ_ROZDZIELONYCH).maybeSingle();
  const ids = (data?.wartosc as { ids?: unknown } | null)?.ids;
  return new Set(Array.isArray(ids) ? ids.map(String) : []);
}

/** Dopisuje produkty do listy rozdzielonych (scalanie ich nie przebudowuje). */
export async function dodajRozdzielone(sb: any, nowe: string[]): Promise<void> {
  const ids = await rozdzieloneId(sb);
  for (const id of nowe) ids.add(id);
  await sb.from("ustawienia").upsert({ klucz: KLUCZ_ROZDZIELONYCH, wartosc: { ids: [...ids].sort() }, zaktualizowano: new Date().toISOString() });
}
