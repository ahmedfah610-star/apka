/** Krótki opis błędu Allegro dla panelu. */
export function opisBledu(m: string): string {
  if (/→ 404/.test(m)) return "oferty nie ma już na Allegro";
  if (/→ 403/.test(m)) return "Allegro nie daje dostępu do tej oferty";
  if (/→ 429/.test(m)) return "Allegro chwilowo ogranicza zapytania — spróbuj za minutę";
  if (/→ 401|Brak połączenia/.test(m)) return "sklep nie jest połączony z Allegro";
  return m.slice(0, 160);
}
