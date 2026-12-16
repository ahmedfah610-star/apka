import { describe, expect, it } from "vitest";
import { szacowanaDostawa, zdazyNaOkazje } from "@/lib/dostawaTermin";

const d = (s: string) => new Date(`${s}T10:00:00`);

describe("przewidywana dostawa: nadanie dziś lub jutro + 1 dzień InPost", () => {
  it("środa → czwartek–piątek", () => {
    expect(szacowanaDostawa(d("2026-12-16")).tekst).toBe("czw.–pt., 17 gru–18 gru");
  });
  it("piątek → poniedziałek–wtorek", () => {
    expect(szacowanaDostawa(d("2026-12-18")).tekst).toBe("pon.–wt., 21 gru–22 gru");
  });
  it("sobota → wtorek–środa (nadanie w poniedziałek lub wtorek)", () => {
    expect(szacowanaDostawa(d("2026-12-19")).tekst).toBe("wt.–śr., 22 gru–23 gru");
  });
  it("wieczorem w dzień roboczy liczy tak samo", () => {
    expect(szacowanaDostawa(new Date("2026-12-16T22:30:00")).tekst).toBe("czw.–pt., 17 gru–18 gru");
  });
});

describe("prezent: zdąży na okazję", () => {
  it("przed Świętami — tylko gdy najpóźniejsza dostawa jest przed Wigilią", () => {
    expect(zdazyNaOkazje(d("2026-12-16"))).toBe("przed Świętami");
    expect(zdazyNaOkazje(d("2026-12-21"))).toBe("przed Świętami"); // pon. → wt.–śr. 22–23
    expect(zdazyNaOkazje(d("2026-12-22"))).toBeNull(); // wt. → śr.–czw. 23–24: może nie zdążyć
  });
  it("po Świętach nic, a w styczniu Dzień Babci i Dziadka", () => {
    expect(zdazyNaOkazje(d("2026-12-28"))).toBeNull();
    expect(zdazyNaOkazje(d("2027-01-08"))).toBe("na Dzień Babci i Dziadka");
    expect(zdazyNaOkazje(d("2027-01-20"))).toBeNull();
  });
  it("poza sezonem okazji — brak", () => {
    expect(zdazyNaOkazje(d("2027-03-10"))).toBeNull();
  });
});
