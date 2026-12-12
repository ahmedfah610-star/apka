import jpeg from "jpeg-js";

// „Odcisk” zdjęcia (dHash, 64 bity): to samo zdjęcie wgrane na Allegro drugi raz (inny plik,
// ten sam obraz) daje odcisk różniący się o 0–kilka bitów; inne zdjęcie — o kilkanaście i więcej.
// Używamy miniatur z Allegro (s128), więc pobieranie jest szybkie i lekkie.

export const PROG_TO_SAMO_ZDJECIE = 6;
const pamiec = new Map<string, string | null>();

const miniatura = (u: string) => u.replace(/(https:\/\/a\.allegroimg\.com\/)(original|s\d+)\//, "$1s128/");

export async function odcisk(url: string): Promise<string | null> {
  if (!/^https:\/\/a\.allegroimg\.com\//.test(url)) return null; // tylko zdjęcia z Allegro
  const u = miniatura(url);
  if (pamiec.has(u)) return pamiec.get(u)!;
  let wynik: string | null = null;
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const { width: w, height: h, data } = jpeg.decode(Buffer.from(await r.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 32 });
      const G: number[] = [];
      for (let gy = 0; gy < 8; gy++)
        for (let gx = 0; gx < 9; gx++) {
          let s = 0;
          let n = 0;
          for (let y = Math.floor((gy * h) / 8); y < Math.floor(((gy + 1) * h) / 8); y++)
            for (let x = Math.floor((gx * w) / 9); x < Math.floor(((gx + 1) * w) / 9); x++) {
              const i = (y * w + x) * 4;
              s += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              n++;
            }
          G.push(s / Math.max(1, n));
        }
      wynik = "";
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) wynik += G[y * 9 + x] > G[y * 9 + x + 1] ? "1" : "0";
    }
  } catch {
    wynik = null; // brak zdjęcia / nie JPEG — traktujemy jak „nie pasuje”
  }
  if (pamiec.size > 2000) pamiec.clear();
  pamiec.set(u, wynik);
  return wynik;
}

export const roznica = (a: string, b: string) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
};

/** Czy któreś zdjęcie z `a` to to samo zdjęcie co któreś z `b`. */
export async function wspolneZdjecie(a: string[], b: string[]): Promise<boolean> {
  const [oa, ob] = await Promise.all([Promise.all(a.slice(0, 6).map(odcisk)), Promise.all(b.slice(0, 12).map(odcisk))]);
  const A = oa.filter((x): x is string => !!x);
  const B = ob.filter((x): x is string => !!x);
  return A.some((x) => B.some((y) => roznica(x, y) <= PROG_TO_SAMO_ZDJECIE));
}
