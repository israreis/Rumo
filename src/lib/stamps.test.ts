import { describe, expect, it } from "vitest";
import { collection, stampDate, tripStamps } from "./stamps";

const trip = {
  id: "t1",
  name: "Reino Unido e Islândia",
  end_date: "2027-10-31",
  trip_destinations: [
    { city: "Londres", country: "Reino Unido", arrival_date: "2027-10-16" },
    { city: "Edimburgo", country: "Reino Unido", arrival_date: "2027-10-20" },
    { city: "Ilha de Skye (Portree)", country: "Reino Unido", arrival_date: "2027-10-23" },
    { city: "Edimburgo", country: "Reino Unido", arrival_date: "2027-10-25" },
    { city: "Reykjavík", country: "Islândia", arrival_date: "2027-10-28" },
  ],
};

describe("stamps", () => {
  it("formats the date like a stamp", () => {
    expect(stampDate("2027-10-21")).toBe("21 OUT 2027");
  });

  it("makes one stamp per country, entered through the first city, only", () => {
    const s = tripStamps(trip, "2027-10-24");
    expect(s.map((x) => x.main)).toEqual(["Reino Unido", "Islândia"]);
    expect(s[0]!.top).toBe("Londres");
    expect(s[0]!.bottom).toBe("16 OUT 2027");
    expect(s.filter((x) => x.earned).map((x) => x.main)).toEqual(["Reino Unido"]);
    expect(Math.abs(s[0]!.tilt)).toBeLessThanOrEqual(7);
  });

  it("counts cities and countries of the collected stamps only", () => {
    const c = collection([trip], "2027-11-01");
    expect(c.earned).toHaveLength(2);
    expect(c.pending).toHaveLength(0);
    expect(c.cities).toBe(4);
    expect(c.countries).toBe(2);
    expect(collection([trip], "2027-10-01").earned).toHaveLength(0);
  });

  it("lists each country only once in 'para carimbar'", () => {
    const again = { ...trip, id: "t3", end_date: "2028-05-10", trip_destinations: [{ city: "Manchester", country: "Reino Unido", arrival_date: "2028-05-01" }] };
    const c = collection([trip, again], "2027-10-01");
    expect(c.pending.map((x) => x.main)).toEqual(["Reino Unido", "Islândia"]);
  });

  it("a finished trip stamps all its countries, even with arrival dates left in the future", () => {
    const done = {
      id: "t2", name: "Lisboa e Porto", end_date: "2025-12-26",
      trip_destinations: [
        { city: "Lisboa", country: "Portugal", arrival_date: "2026-12-16" },
        { city: "Porto", country: "Portugal", arrival_date: null },
      ],
    };
    const c = collection([done], "2026-11-16");
    expect(c.earned).toHaveLength(1);
    expect(c.cities).toBe(2);
    expect(c.countries).toBe(1);
    expect(c.earned.find((x) => x.main === "Portugal")!.bottom).toBe("26 DEZ 2025");
  });

  it("adds stamps typed in by hand to the collection and its counters", () => {
    const manual = [
      { id: "m1", country: "Argentina", entry_city: "Buenos Aires", stamped_on: "2019-07-10", note: null },
      { id: "m2", country: "Portugal", entry_city: null, stamped_on: "2022-05-02", note: "Lua de mel" },
    ];
    const c = collection([trip], "2027-10-01", manual);
    expect(c.earned.map((x) => x.main)).toEqual(["Portugal", "Argentina"]);
    expect(c.countries).toBe(2);
    expect(c.cities).toBe(1);
    expect(c.earned[0]!.top).toBe("");
    expect(c.earned[0]!.tripName).toBe("Lua de mel");
    expect(c.earned[1]!.bottom).toBe("10 JUL 2019");
  });

  it("alternates round and rectangular stamps in date order", () => {
    const manual = ["2019-01-01", "2019-02-01", "2019-03-01", "2019-04-01"].map((d, i) => ({ id: `x${i}`, country: `País ${i}`, entry_city: null, stamped_on: d, note: null }));
    const c = collection([], "2026-11-16", manual);
    expect([...c.earned].reverse().map((x) => x.shape)).toEqual(["round", "rect", "round", "rect"]);
    expect([...c.earned].reverse().map((x) => x.tone)).toEqual(["couro", "marinho", "oliva", "couro"]);
  });
});

describe("nome da cidade", () => {
  const top = (city: string) => tripStamps({ ...trip, trip_destinations: [{ city, country: "X", arrival_date: null }] }, "2026-11-16")[0]!.top;
  it("tira só o complemento entre parênteses do fim", () => {
    expect(top("Ilha de Skye (Portree) ")).toBe("Ilha de Skye");
    expect(top("A (b) c")).toBe("A (b) c");
  });
  it("não trava com texto hostil", () => {
    const t = performance.now();
    top("(".repeat(300_000));
    expect(performance.now() - t).toBeLessThan(1000);
  });
});
