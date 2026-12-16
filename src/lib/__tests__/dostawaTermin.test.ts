import { describe, expect, it } from "vitest";
import { szacowanaDostawa, zdazyNaOkazje } from "@/lib/dostawaTermin";

const d = (s: string) => new Date(`${s}T10:00:00`);

describe("przewidywana dostawa: jeden dzień, 2 dni robocze od zamówienia", () => {
  it("środa → piątek", () => {
    expect(szacowanaDostawa(d("2026-12-16")).tekst).toBe("pt., 18 gru");
  });
  it("piątek → wtorek", () => {
    expect(szacowanaDostawa(d("2026-12-18")).tekst).toBe("wt., 22 gru");
  });
  it("sobota → środa (nadanie w poniedziałek)", () => {
    expect(szacowanaDostawa(d("2026-12-19")).tekst).toBe("śr., 23 gru");
  });
  it("wieczorem w dzień roboczy liczy tak samo", () => {
    expect(szacowanaDostawa(new Date("2026-12-16T22:30:00")).tekst).toBe("pt., 18 gru");
  });
});

describe("prezent: zdąży na okazję", () => {
  it("przed Świętami — tylko gdy dostawa wypada przed Wigilią", () => {
    expect(zdazyNaOkazje(d("2026-12-16"))).toBe("przed Świętami");
    expect(zdazyNaOkazje(d("2026-12-21"))).toBe("przed Świętami"); // pon. → śr. 23
    expect(zdazyNaOkazje(d("2026-12-22"))).toBeNull(); // wt. → czw. 24: może nie zdążyć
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
