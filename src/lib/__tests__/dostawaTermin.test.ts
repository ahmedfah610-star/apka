import { describe, expect, it } from "vitest";
import { szacowanaDostawa, zdazyNaOkazje } from "@/lib/dostawaTermin";

const d = (s: string) => new Date(`${s}T10:00:00`);

describe("przewidywana dostawa: 2–3 dni robocze od zamówienia", () => {
  it("środa → piątek–poniedziałek", () => {
    expect(szacowanaDostawa(d("2026-12-16")).tekst).toBe("pt.–pon., 18 gru–21 gru");
  });
  it("piątek → wtorek–środa", () => {
    expect(szacowanaDostawa(d("2026-12-18")).tekst).toBe("wt.–śr., 22 gru–23 gru");
  });
  it("sobota → środa–czwartek (nadanie w poniedziałek lub wtorek)", () => {
    expect(szacowanaDostawa(d("2026-12-19")).tekst).toBe("śr.–czw., 23 gru–24 gru");
  });
  it("wieczorem w dzień roboczy liczy tak samo", () => {
    expect(szacowanaDostawa(new Date("2026-12-16T22:30:00")).tekst).toBe("pt.–pon., 18 gru–21 gru");
  });
});

describe("prezent: zdąży na okazję", () => {
  it("przed Świętami — tylko gdy najpóźniejsza dostawa jest przed Wigilią", () => {
    expect(zdazyNaOkazje(d("2026-12-16"))).toBe("przed Świętami");
    expect(zdazyNaOkazje(d("2026-12-18"))).toBe("przed Świętami"); // pt. → wt.–śr. 22–23
    expect(zdazyNaOkazje(d("2026-12-19"))).toBeNull(); // sob. → śr.–czw. 23–24: może nie zdążyć
    expect(zdazyNaOkazje(d("2026-12-21"))).toBeNull();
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
